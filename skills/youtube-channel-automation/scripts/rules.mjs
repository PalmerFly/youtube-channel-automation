// Pure rules: what must be true before a video can be approved, when it goes out, and how it did.
import { createHash } from "node:crypto";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// YouTube counts the separators, and two extra characters for a tag with spaces.
export const tagLength = (tags) => tags.reduce((n, t) => n + t.length + (/\s/.test(t) ? 2 : 0), 0) + Math.max(0, tags.length - 1);

const numbers = (s) => (String(s ?? "").match(/\d[\d.,]*/g) ?? []).map((n) => n.replace(/[.,]+$/, "").replace(/,(?=\d{3})/g, ""));
const spoken = (script) => (script?.scenes ?? []).map((s) => [s.text, s.value, s.label, s.say, ...(s.items ?? [])].filter(Boolean).join(" ")).join(" ");

// Share of three-word runs two scripts have in common. Near copies are what YouTube calls inauthentic content.
export function overlap(a, b) {
  const runs = (s) => {
    const w = s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    return new Set(w.slice(2).map((_, i) => w.slice(i, i + 3).join(" ")));
  };
  const [x, y] = [runs(a), runs(b)];
  if (!x.size || !y.size) return 0;
  return [...x].filter((r) => y.has(r)).length / Math.min(x.size, y.size);
}

export function checkVideo(video, script, others = []) {
  const bad = [];
  const { title = "", description = "", tags = [], facts = [] } = video;
  if (!title.trim()) bad.push("title is empty");
  if ([...title].length > 100) bad.push(`title has ${[...title].length} characters; YouTube allows 100`);
  if (/[<>]/.test(title + description)) bad.push("title and description can't contain < or >");
  if (!description.trim()) bad.push("description is empty");
  if (Buffer.byteLength(description) > 5000) bad.push(`description is ${Buffer.byteLength(description)} bytes; keep it under 5,000`);
  if (tagLength(tags) > 500) bad.push(`tags add up to ${tagLength(tags)} characters; YouTube allows 500`);
  if (typeof video.madeForKids !== "boolean") bad.push("madeForKids must be true or false: YouTube requires the answer");
  if (typeof video.syntheticMedia !== "boolean") bad.push("syntheticMedia must be true or false: does it show realistic altered or AI-generated people, places or events?");
  for (const [i, f] of facts.entries()) if (!f.text || !/^https?:\/\//.test(f.source ?? "")) bad.push(`fact ${i + 1} needs its text and a source link`);
  const known = new Set(facts.flatMap((f) => numbers(f.text)));
  for (const n of new Set(numbers(`${title} ${video.thumbnailText ?? ""} ${spoken(script)}`))) if (!known.has(n)) bad.push(`the number ${n} isn't in facts`);
  for (const o of others) {
    const share = overlap(spoken(script), spoken(o.script));
    if (share > 0.3) bad.push(`${Math.round(share * 100)}% of the script repeats ${o.slug}`);
    if (o.title && o.title.trim().toLowerCase() === title.trim().toLowerCase()) bad.push(`${o.slug} already has this title`);
  }
  return bad;
}

// An approval is for exactly these words and these files. Change one and it no longer counts.
export function fingerprint(video, files) {
  const h = createHash("sha256");
  const { title, description, tags, category, language, madeForKids, syntheticMedia } = video;
  h.update(JSON.stringify([title, description, tags, category, language, madeForKids, syntheticMedia]));
  for (const f of files) h.update("\0").update(f ?? "");
  return h.digest("hex");
}

// Wall-clock time in a time zone to a UTC date, daylight saving included.
export function zoned(y, m, d, hh, mm, timeZone) {
  const want = Date.UTC(y, m - 1, d, hh, mm);
  const shown = (t) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(t).map((x) => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
  let t = want;
  for (let i = 0; i < 2; i++) t += want - shown(t);
  return new Date(t);
}

// First publishing slot after `from` that no other video has. Slots look like "Tue 17:00".
export function nextSlot(slots, timeZone, taken = [], from = new Date()) {
  const parsed = slots.map((s) => {
    const m = /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) ([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
    if (!m) throw new Error(`slots must look like "Tue 17:00", got "${s}"`);
    return { day: DAYS.indexOf(m[1]), hh: +m[2], mm: +m[3] };
  });
  if (!parsed.length) throw new Error("channel.json has no slots");
  const used = new Set(taken.map((t) => new Date(t).getTime()));
  const [y, mo, d] = new Intl.DateTimeFormat("en-CA", { timeZone }).format(from).split("-").map(Number);
  for (let i = 0; i < 730; i++) {
    const day = new Date(Date.UTC(y, mo - 1, d + i));
    const found = parsed
      .filter((s) => s.day === day.getUTCDay())
      .map((s) => zoned(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), s.hh, s.mm, timeZone))
      .filter((t) => t > from && !used.has(t.getTime()))
      .sort((a, b) => a - b)[0];
    if (found) return found;
  }
  throw new Error("no free slot in the next two years");
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

// Each video against the channel's own median. Short and long videos are never mixed, and the first week doesn't count.
export function score(videos, now = new Date()) {
  const rows = videos.map((v) => ({ ...v, days: (now - new Date(v.published)) / 864e5, kind: v.seconds <= 180 ? "up to 3 min" : "over 3 min" }));
  return rows
    .map((v) => {
      const peers = rows.filter((o) => o.kind === v.kind && o.days >= 7);
      const mid = median(peers.map((o) => o.views));
      return { ...v, times: v.days >= 7 && peers.length >= 3 && mid > 0 ? v.views / mid : null };
    })
    .sort((a, b) => (b.times ?? -1) - (a.times ?? -1) || b.views - a.views);
}

export const isoSeconds = (s) => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s) ?? [];
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
};

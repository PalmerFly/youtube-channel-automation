// Builds a narrated video, its captions and a thumbnail from script.json, on this computer.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { extname, join, resolve } from "node:path";
import { avatarClip } from "./avatar.mjs";
import { makeThumbnail } from "./thumbnail.mjs";
import { brandOf, esc, hyperframes, r, sizeOf, writeProject } from "./project.mjs";

const TYPES = ["avatar", "title", "point", "quote", "stat", "list", "image", "end"];
const stamp = (t) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace(".", ",");

// Captions follow the voice: each line is split into short pieces, timed by their length.
export function captions(lines) {
  let n = 0;
  return lines.flatMap(({ text, at, length }) => {
    const pieces = text.match(/[^.!?,;:]+(?:[.!?,;:]+(?=\s|$)|[.,:]\S*)*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
    const joined = pieces.reduce((a, p) => (a.length && (a.at(-1) + " " + p).length <= 60 ? [...a.slice(0, -1), a.at(-1) + " " + p] : [...a, p]), []);
    const total = joined.reduce((x, p) => x + p.length, 0);
    let t = at;
    return joined.map((p) => {
      const end = t + (length * p.length) / total;
      const out = `${++n}\n${stamp(t)} --> ${stamp(end)}\n${p}\n`;
      t = end;
      return out;
    });
  }).join("\n");
}

export async function buildVideo({ dir, script, title, thumbnailText, brand: brandIn, voice: voiceName, avatar, render }) {
if (avatar?.id && !render) throw new Error("This video uses an avatar, and HeyGen charges for it. Read the script, then run make with --render.");
const speaks = (s) => !!avatar?.id && !!s.say;
for (const [i, s] of script.scenes.entries()) if (s.type === "avatar" && !speaks(s)) throw new Error(`scene ${i + 1}: an avatar scene needs "say", and "avatar" in channel.json`);
for (const [i, s] of script.scenes.entries()) if (!TYPES.includes(s.type)) throw new Error(`scene ${i + 1}: type must be one of ${TYPES.join(", ")}`);
const brand = brandOf(brandIn);
const format = script.format ?? "16:9";
const [W, H] = sizeOf(format);
const tall = H >= W;
const out = join(dir, "project");
const assets = join(out, "assets");
mkdirSync(assets, { recursive: true });

const seconds = (path) => {
  const p = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], { encoding: "utf8" });
  const n = Number(p.stdout);
  if (!(n > 0)) throw new Error(`Could not read the length of ${path}`);
  return n;
};

// One voice file per line, named after its text: an unchanged line is never spoken twice.
function voice(scene) {
  if (!voiceName || !scene.say) return null;
  const hash = createHash("sha1").update(`${voiceName}|${scene.say}`).digest("hex").slice(0, 10);
  const name = `voice-${hash}.wav`;
  if (!existsSync(join(assets, name))) {
    writeFileSync(join(assets, `voice-${hash}.txt`), scene.say);
    hyperframes(out, ["tts", "--text-file", `assets/voice-${hash}.txt`, "--voice", voiceName, "--output", `assets/${name}`]);
  }
  return { name, length: seconds(join(assets, name)) };
}

function picture(scene, i) {
  const name = `image-${i + 1}${extname(scene.src).toLowerCase()}`;
  cpSync(resolve(dir, scene.src), join(assets, name));
  return name;
}

// Japanese and Chinese have no spaces: two characters count as one word.
const words = (s) => {
  const text = [s.text, s.value, s.label, ...(s.items ?? [])].filter(Boolean).join(" ");
  const cjk = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length ?? 0;
  return text.split(/\s+/).length + cjk / 2;
};
// A big number never runs past the margins.
const fit = (v) => Math.round(Math.min(tall ? 230 : 260, (W - (tall ? 180 : avatar?.id ? 650 : 340)) / (String(v).length * 0.6)));
const body = [];
const js = [];
const lines = [];
const clips = [];
let t = 0;
for (const [i, s] of script.scenes.entries()) {
  const id = `s${i + 1}`;
  const clip = speaks(s) ? await avatarClip({ avatar, text: s.say, format: s.type === "avatar" ? format : "1:1", resolution: s.type === "avatar" ? "1080p" : "720p", dir: assets }) : null;
  if (clip) clips.push(clip);
  const v = clip ? { name: clip, length: seconds(join(assets, clip)) } : voice(s);
  const lead = clip ? 0 : 0.25;
  const d = clip ? v.length : v ? v.length + 0.7 : Math.max(2.8, words(s) / 3.2 + 1.2);
  const html = {
    title: () => `<h1>${esc(s.text)}</h1>${s.label ? `<p class="sub">${esc(s.label)}</p>` : ""}`,
    point: () => `<h2>${esc(s.text)}</h2>${s.label ? `<p class="sub">${esc(s.label)}</p>` : ""}`,
    quote: () => `<blockquote>${esc(s.text)}</blockquote>${s.label ? `<p class="sub">${esc(s.label)}</p>` : ""}`,
    stat: () => `<div class="value" style="font-size:${fit(s.value)}px">${esc(s.value)}</div><p class="sub">${esc(s.label)}</p>`,
    list: () => `${s.text ? `<h2>${esc(s.text)}</h2>` : ""}<ol>${s.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>`,
    end: () => `<h1>${esc(s.text)}</h1>${s.label ? `<p class="sub">${esc(s.label)}</p>` : ""}`,
    image: () => "",
    avatar: () => (s.text ? `<p class="name">${esc(s.text)}</p>` : ""),
  }[s.type]();
  const inner = s.type === "image" ? `<figure><img src="assets/${picture(s, i)}" alt="${esc(s.label)}">${s.label ? `<figcaption>${esc(s.label)}</figcaption>` : ""}</figure>` : html;
  body.push(`<section id="${id}" class="clip scene ${s.type}" data-start="${r(t)}" data-duration="${r(d)}" data-track-index="1"><div class="in">${inner}</div></section>`);
  if (v) lines.push({ text: s.say, at: t + lead, length: v.length });
  if (clip) body.push(`<video id="${id}-avatar" class="clip ${s.type === "avatar" ? "full" : "corner"}" src="assets/${clip}" data-start="${r(t)}" data-duration="${r(d)}" data-track-index="2" data-has-audio="true" playsinline></video>`);
  else if (v) body.push(`<audio id="${id}-voice" class="clip" src="assets/${v.name}" data-start="${r(t + 0.25)}" data-duration="${r(v.length)}" data-track-index="2" data-volume="1"></audio>`);
  const parts = s.type === "list" ? `#${id} h2, #${id} li` : `#${id} .in > *`;
  if (inner) js.push(`tl.fromTo("${parts}", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out", stagger: ${s.type === "list" ? r(Math.min(0.9, (d - 1.6) / s.items.length)) : 0.14} }, ${r(t + 0.1)});`);
  t += d;
}

const px = (wide, narrow) => `${tall ? narrow : wide}px`;
const css = `
.scene { display: flex; align-items: center; padding: 0 ${px(170, 90)}; }
${avatar?.id && !tall ? ".scene { padding-right: 480px; }" : ""}
.scene.avatar { z-index: 2; align-items: flex-end; padding: 0 ${px(90, 70)} ${px(80, 480)}; }
.name { display: inline-block; padding: 16px 28px; border-radius: 12px; background: ${brand.surface}; color: ${brand.ink}; font-size: ${px(40, 44)}; font-weight: 700; }
.full { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1; }
.corner { position: absolute; right: 70px; bottom: ${px(70, 330)}; width: 340px; height: 340px; border-radius: 50%; object-fit: cover; z-index: 1; }
.in { width: 100%; }
h1 { font-size: ${px(108, 92)}; line-height: 1.06; letter-spacing: -0.035em; font-weight: 700; text-wrap: balance; }
h2 { font-size: ${px(80, 74)}; line-height: 1.12; letter-spacing: -0.025em; font-weight: 700; text-wrap: balance; }
.sub { margin-top: 34px; font-size: ${px(42, 44)}; line-height: 1.35; color: ${brand.muted}; max-width: 30em; }
blockquote { font-size: ${px(70, 64)}; line-height: 1.25; font-weight: 700; color: ${brand.accent}; text-wrap: balance; }
.value { line-height: 1; font-weight: 900; letter-spacing: -0.05em; color: ${brand.accent}; font-variant-numeric: tabular-nums; }
ol { margin-top: 44px; padding-left: 1.3em; font-size: ${px(50, 50)}; line-height: 1.3; }
li { margin-bottom: 24px; padding-left: .3em; }
li::marker { color: ${brand.accent}; font-weight: 700; }
figure { text-align: center; }
figure img { max-width: 100%; max-height: ${Math.round(H * 0.72)}px; border-radius: 16px; }
figcaption { margin-top: 26px; font-size: ${px(36, 40)}; color: ${brand.muted}; }`;

writeProject(out, { title, width: W, height: H, duration: t, brand, css, body: body.join("\n"), script: js.join("\n") });
const files = { video: "video.mp4", thumbnail: "thumbnail.jpg", ...(lines.length && { captions: "captions.srt" }) };
if (lines.length) writeFileSync(join(dir, files.captions), captions(lines));
hyperframes(out, ["check"]);
if (render) {
  hyperframes(out, ["render", "--output", "../video.mp4"]);
  const picture = script.scenes.find((x) => x.type === "image");
  makeThumbnail({ dir, text: thumbnailText || title, brand, clip: clips[0] && join(assets, clips[0]), image: picture && resolve(dir, picture.src) });
}
return { files, seconds: t };
}

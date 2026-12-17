#!/usr/bin/env node
// Runs one YouTube channel from a folder: plan, make, check, approve, publish, report.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, join, resolve } from "node:path";
import { checkVideo, fingerprint, isoSeconds, nextSlot, score } from "./rules.mjs";

const USAGE = `Usage: yt-channel <command> <channel folder> [video] [options]

  init <folder>              create channel.json
  ideas <folder>             five topics from the channel and its results
  write <folder> <video>     draft the script and texts (--topic="..." --source=<link>, repeat it for more;
                             --short for a vertical Short, --minutes=8 for a long video)
  avatars <folder>           the avatars in your HeyGen account, to choose one
  new <folder> <video>       create videos/<video>/ with empty files
  status <folder>            every video and its next step
  make <folder> <video>      build the video from script.json (--render for the MP4,
                             --no-voice for a silent one)
  check <folder> <video>     title, tags, facts, repetition, files
  approve <folder> <video>   you watched it and it can go out
  connect <folder>           sign in to YouTube
  publish <folder> <video>   upload as private, public at the next free slot (--dry-run, --keep-private)
  report <folder>            each video against the channel's median`;

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith("--")));
const [command, folder, name] = argv.filter((a) => !a.startsWith("--"));
if (!command || !folder) { console.log(USAGE); process.exit(argv.includes("--help") ? 0 : 1); }

const root = resolve(folder);
const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const save = (f, v) => writeFileSync(f, JSON.stringify(v, null, 2) + "\n");
const stop = (m) => { throw new Error(m); };
const channelFile = join(root, "channel.json");
const channel = () => (existsSync(channelFile) ? json(channelFile) : stop(`No channel.json in ${root}. Run init first.`));
const id = () => basename(root);
const slug = (s) => (/^[a-z0-9][a-z0-9-]*$/.test(s ?? "") ? s : stop("Name the video with lowercase letters, numbers and hyphens"));

function load(v) {
  const dir = join(root, "videos", slug(v));
  if (!existsSync(join(dir, "video.json"))) stop(`There is no ${dir}/video.json. Run new first.`);
  const video = json(join(dir, "video.json"));
  const script = existsSync(join(dir, "script.json")) ? json(join(dir, "script.json")) : null;
  const path = (k) => (video[k] ? resolve(dir, video[k]) : null);
  return { slug: v, dir, video, script, title: video.title, path, save: () => save(join(dir, "video.json"), video) };
}
const all = () => {
  const dir = join(root, "videos");
  return existsSync(dir) ? readdirSync(dir).filter((v) => existsSync(join(dir, v, "video.json"))).sort().map(load) : [];
};

function problems(v) {
  const bad = checkVideo(v.video, v.script, all().filter((o) => o.slug !== v.slug));
  for (const k of ["video", "thumbnail", "captions"]) {
    const p = v.path(k);
    if (p ? !existsSync(p) : k === "video") bad.push(p ? `${v.video[k]} doesn't exist` : "there is no video yet: make it, or put your own MP4 in the folder and its name in video.json");
  }
  if (v.video.usesAvatar && v.video.syntheticMedia === false) bad.push("syntheticMedia must be true: the video shows an AI avatar");
  const mp4 = v.path("video");
  if (mp4 && existsSync(mp4)) {
    const p = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", mp4], { encoding: "utf8" });
    const info = p.status === 0 ? JSON.parse(p.stdout) : {};
    if (!(info.format?.duration > 0) || !info.streams?.some((s) => s.codec_type === "video")) bad.push(`${v.video.video} isn't a playable video`);
  }
  const img = v.path("thumbnail");
  if (img && existsSync(img) && statSync(img).size > 2 * 1024 * 1024) bad.push("the thumbnail is over 2 MB");
  return bad;
}
const print = (v) => fingerprint(v.video, ["video", "thumbnail", "captions"].map((k) => (v.path(k) && existsSync(v.path(k)) ? readFileSync(v.path(k)) : "")));
const approved = (v) => !!v.video.approval && v.video.approval.fingerprint === print(v);
const local = (d, c) => new Intl.DateTimeFormat("en-GB", { timeZone: c.timeZone, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(d)) + ` (${c.timeZone})`;

function nextStep(v, c) {
  if (v.video.youtubeId) return v.video.publishAt ? `${new Date(v.video.publishAt) > new Date() ? "goes public" : "public since"} ${local(v.video.publishAt, c)}` : "uploaded, private";
  if (!v.path("video") && !v.script?.scenes?.length) return "write the script";
  if (!v.path("video") || !existsSync(v.path("video"))) return "make it";
  const bad = problems(v);
  if (bad.length) return `fix ${bad.length} problem${bad.length > 1 ? "s" : ""} (run check)`;
  if (!approved(v)) return v.video.approval ? "changed after approval: watch and approve again" : "watch it and approve it";
  return "publish";
}

const commands = {
  init() {
    if (existsSync(channelFile)) stop(`${channelFile} already exists`);
    mkdirSync(join(root, "videos"), { recursive: true });
    save(channelFile, {
      name: "", about: "", audience: "", topics: [], avoid: [], language: "en", category: "27",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, slots: ["Tue 17:00"], voice: "af_heart", avatar: null,
      ai: { provider: "", model: "" },
      brand: { background: "#F4F1EA", surface: "#FFFFFF", ink: "#1B1B1F", muted: "#5F5D57", accent: "#C2410C", font: "Inter" },
    });
    console.log(`Created ${channelFile}. Fill in name, about, audience, topics and slots.`);
  },

  async ideas() {
    const c = channel();
    const { ideas } = await import("./write.mjs");
    const report = join(root, "report.md");
    const list = await ideas(c, all().map((v) => v.video.title || v.slug), existsSync(report) ? readFileSync(report, "utf8").slice(0, 12000) : "");
    const md = list.map((x, i) => `${i + 1}. **${x.title}**\n   ${x.question}\n   ${x.why}`).join("\n");
    writeFileSync(join(root, "ideas.md"), `# Ideas\n\n${md}\n`);
    console.log(`${md}\n\nSaved in ideas.md. Pick one, find a source you trust, and run write.`);
  },

  async write() {
    const c = channel();
    const of = (k) => argv.filter((a) => a.startsWith(`--${k}=`)).map((a) => a.slice(k.length + 3));
    const [topic] = of("topic");
    const sources = of("source");
    if (!topic || !sources.length) stop('write needs --topic="..." and at least one --source=<link>: the video only says what its sources say');
    const dir = join(root, "videos", slug(name));
    if (existsSync(join(dir, "script.json")) && json(join(dir, "script.json")).scenes.length) stop(`${dir} already has a script. Delete script.json to write it again.`);
    const [minutes] = of("minutes");
    if (minutes && !(minutes >= 1 && minutes <= 20)) stop("--minutes goes from 1 to 20");
    if (minutes && flags.has("--short")) stop("Choose --short or --minutes, not both");
    const { draft } = await import("./write.mjs");
    const d = await draft(c, topic, sources, { short: flags.has("--short"), minutes: Number(minutes) || 1 });
    if (!existsSync(dir)) commands.new();
    save(join(dir, "script.json"), d.script);
    save(join(dir, "video.json"), { ...json(join(dir, "video.json")), ...d.texts });
    console.log(`Draft in ${dir}: "${d.texts.title}", ${d.script.scenes.length} scenes, ${d.texts.facts.length} facts found word for word in the sources.`);
    if (d.dropped.length) console.log(`Left out of facts because the source doesn't say it like that:\n- ${d.dropped.join("\n- ")}`);
    console.log("Read script.json, answer madeForKids and syntheticMedia in video.json, and run make.");
  },

  async avatars() {
    const { avatars } = await import("./avatar.mjs");
    const list = await avatars();
    console.log(`${list.map((a) => `${a.id}  ${a.name ?? ""}`).join("\n")}\n\nPut one in channel.json: "avatar": { "id": "..." }`);
  },

  new() {
    const c = channel();
    const dir = join(root, "videos", slug(name));
    if (existsSync(dir)) stop(`${dir} already exists`);
    mkdirSync(dir, { recursive: true });
    save(join(dir, "video.json"), { title: "", description: "", tags: [], category: c.category, language: c.language, madeForKids: null, syntheticMedia: null, facts: [], thumbnailText: "", video: null, thumbnail: null, captions: null });
    save(join(dir, "script.json"), { format: "16:9", scenes: [] });
    console.log(`Created ${dir}`);
  },

  status() {
    const c = channel();
    const list = all();
    console.log(`${c.name || id()}: ${list.length} video${list.length === 1 ? "" : "s"}`);
    for (const v of list) console.log(`- ${v.slug}: ${nextStep(v, c)}`);
    const open = list.filter((v) => !v.video.youtubeId).length;
    console.log(`Next free slot: ${local(nextSlot(c.slots, c.timeZone, list.map((v) => v.video.publishAt).filter(Boolean)), c)}. Not uploaded yet: ${open}.`);
  },

  async make() {
    const c = channel();
    const v = load(name);
    if (!v.script?.scenes?.length) stop("script.json has no scenes yet");
    const { buildVideo } = await import("./video.mjs");
    const own = v.video.thumbnail && v.video.thumbnail !== "thumbnail.jpg" ? v.video.thumbnail : null;
    const { files, seconds } = await buildVideo({ dir: v.dir, script: v.script, title: v.video.title || v.slug, thumbnailText: v.video.thumbnailText, avatar: v.script.avatar === false ? null : c.avatar, brand: c.brand, voice: flags.has("--no-voice") ? null : c.voice, render: flags.has("--render") });
    if (flags.has("--render")) { Object.assign(v.video, { captions: null, usesAvatar: v.script.avatar !== false && !!c.avatar?.id && v.script.scenes.some((s) => s.say) }, files, own && { thumbnail: own }); v.save(); }
    console.log(flags.has("--render") ? `Made ${join(v.dir, files.video)}, ${seconds.toFixed(1)} s` : "The project is ready. Add --render for the MP4.");
  },

  check() {
    channel();
    const bad = problems(load(name));
    if (bad.length) stop(`${bad.length} to fix:\n- ${bad.join("\n- ")}`);
    console.log("Ready to watch and approve.");
  },

  approve() {
    channel();
    const v = load(name);
    const bad = problems(v);
    if (bad.length) stop(`Not yet:\n- ${bad.join("\n- ")}`);
    v.video.approval = { at: new Date().toISOString(), fingerprint: print(v) };
    v.save();
    console.log(`Approved: "${v.video.title}". Any change to the video or its texts cancels this.`);
  },

  async connect() {
    const c = channel();
    const { connect } = await import("./youtube.mjs");
    const ch = await (await connect(id())).channel();
    c.youtubeChannelId = ch.id;
    save(channelFile, c);
    console.log(`Connected to ${ch.snippet.title} (${ch.id})`);
  },

  async publish() {
    const c = channel();
    const v = load(name);
    const { video } = v;
    if (video.youtubeId && video.delivered) stop(`Already uploaded: https://youtu.be/${video.youtubeId}`);
    const bad = video.youtubeId ? [] : problems(v);
    if (bad.length) stop(`Not yet:\n- ${bad.join("\n- ")}`);
    if (!video.youtubeId && !approved(v)) stop("Not approved, or changed since it was. Watch it and run approve.");
    const when = video.youtubeId ? video.publishAt : flags.has("--keep-private") ? null : nextSlot(c.slots, c.timeZone, all().map((o) => o.video.publishAt).filter(Boolean), new Date(Date.now() + 36e5)).toISOString();
    const resource = {
      snippet: { title: video.title, description: video.description, tags: video.tags, categoryId: video.category, defaultLanguage: video.language, defaultAudioLanguage: video.language },
      status: { privacyStatus: "private", ...(when && { publishAt: when }), selfDeclaredMadeForKids: video.madeForKids, containsSyntheticMedia: video.syntheticMedia },
    };
    if (flags.has("--dry-run")) return console.log(`${JSON.stringify(resource, null, 2)}\n\nNothing was uploaded. It would ${when ? `go public ${local(when, c)}` : "stay private"}.`);

    const { open } = await import("./youtube.mjs");
    const yt = await open(id());
    const ch = await yt.channel();
    if (!c.youtubeChannelId || ch.id !== c.youtubeChannelId) stop(`You are signed in to ${ch.snippet.title}, not to this folder's channel. Run connect.`);
    if (!video.youtubeId) {
      const up = await yt.upload(v.path("video"), resource, console.log);
      // Saved at once: if something fails after this, running publish again never uploads a second copy.
      Object.assign(video, { youtubeId: up.id, publishAt: when });
      v.save();
    }
    const failed = [];
    for (const [what, run] of [["thumbnail", () => yt.thumbnail(video.youtubeId, v.path("thumbnail"))], ["captions", () => yt.captions(video.youtubeId, v.path("captions"), video.language)]]) {
      if (!v.path(what) || video[`${what}Sent`]) continue;
      try { await run(); video[`${what}Sent`] = true; } catch (e) { failed.push(`${what}: ${e.message}`); }
      v.save();
    }
    const s = await yt.status(video.youtubeId);
    console.log(`https://youtu.be/${video.youtubeId}\nYouTube says: ${s?.privacyStatus ?? "unknown"}${s?.publishAt ? `, public ${local(s.publishAt, c)}` : ""}`);
    if (failed.length) stop(`The video is up, but not its ${failed.join("\n")}\nRun publish again to retry only that.`);
    video.delivered = true;
    v.save();
    if (when && !s?.publishAt) stop("YouTube didn't keep the schedule. Set the time in YouTube Studio.");
  },

  async report() {
    const c = channel();
    const { open } = await import("./youtube.mjs");
    const yt = await open(id());
    const ch = await yt.channel();
    const rows = score((await yt.uploads(ch.contentDetails.relatedPlaylists.uploads)).filter((x) => x.status.privacyStatus === "public").map((x) => ({ id: x.id, title: x.snippet.title, published: x.snippet.publishedAt, seconds: isoSeconds(x.contentDetails.duration), views: +(x.statistics.viewCount ?? 0), likes: +(x.statistics.likeCount ?? 0), comments: +(x.statistics.commentCount ?? 0) })));
    const date = new Date().toISOString().slice(0, 10);
    const cell = (s) => s.replace(/\|/g, "\\|");
    const md = `# ${ch.snippet.title}, ${date}\n\n${ch.statistics.hiddenSubscriberCount ? "" : `${(+ch.statistics.subscriberCount).toLocaleString("en-US")} subscribers. `}${rows.length} public videos. "Times" compares a video's views with the channel's median for its length. It needs three videos that are at least a week old.\n\n| Video | Published | Length | Views | Times | Likes | Comments |\n| --- | --- | --- | ---: | ---: | ---: | ---: |\n${rows.map((x) => `| [${cell(x.title)}](https://youtu.be/${x.id}) | ${x.published.slice(0, 10)} | ${x.kind} | ${x.views.toLocaleString("en-US")} | ${x.times == null ? "too soon" : x.times.toFixed(1) + "x"} | ${x.likes.toLocaleString("en-US")} | ${x.comments.toLocaleString("en-US")} |`).join("\n")}\n`;
    writeFileSync(join(root, "report.md"), md);
    console.log(md);
  },
};

try {
  if (!Object.hasOwn(commands, command)) stop(`Unknown command "${command}"\n\n${USAGE}`);
  await commands[command]();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

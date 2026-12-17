// A 1280x720 thumbnail: a few big words in the channel's colors, with the avatar or an image beside them.
import { copyFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { extname, join } from "node:path";
import { esc, hyperframes, writeProject } from "./project.mjs";

const ffmpeg = (args) => {
  const p = spawnSync("ffmpeg", ["-y", "-v", "error", ...args], { encoding: "utf8" });
  if (p.status !== 0) throw new Error(`ffmpeg couldn't make the thumbnail: ${p.stderr}`);
};

export function makeThumbnail({ dir, text, brand, clip, image }) {
  const out = join(dir, "project", "thumbnail");
  const assets = join(out, "assets");
  mkdirSync(assets, { recursive: true });
  const side = clip ? "side.jpg" : image && `side${extname(image).toLowerCase()}`;
  if (clip) ffmpeg(["-ss", "0.5", "-i", clip, "-frames:v", "1", "-q:v", "2", join(assets, side)]);
  else if (image) copyFileSync(image, join(assets, side));
  const room = side ? 660 : 1120;
  const longest = Math.max(...text.split(/\s+/).map((w) => w.length));
  const size = Math.round(Math.min(170, room / (longest * 0.62), Math.sqrt((room * 520) / (text.length * 0.72))));
  const css = `
.words { position: absolute; left: 80px; top: 0; width: ${room}px; height: 720px; display: flex; flex-direction: column; justify-content: center; }
.words p { font-size: ${size}px; line-height: 1.04; font-weight: 900; letter-spacing: -0.04em; text-wrap: balance; }
.words i { width: 150px; height: 16px; margin-bottom: 34px; background: ${brand.accent}; }
.side { position: absolute; right: 0; top: 0; width: 480px; height: 720px; object-fit: cover; }`;
  writeProject(out, { title: text, width: 1280, height: 720, duration: 1, brand, css, body: `<section id="thumb" class="clip scene" data-start="0" data-duration="1" data-track-index="1"><div class="words"><i></i><p>${esc(text)}</p></div>${side ? `<img class="side" src="assets/${side}" alt="">` : ""}</section>`, script: "" });
  hyperframes(out, ["render", "--output", "thumbnail.mp4"]);
  ffmpeg(["-ss", "0.5", "-i", join(out, "thumbnail.mp4"), "-frames:v", "1", "-q:v", "2", join(dir, "thumbnail.jpg")]);
}

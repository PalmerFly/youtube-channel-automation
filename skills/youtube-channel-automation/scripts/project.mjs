// Shared helpers: brand, sizes, and the HyperFrames project around a set of scenes.
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

export const HYPERFRAMES = "hyperframes@0.10.46";
export const SIZES = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] };
export const DEFAULT_BRAND = { background: "#F4F1EA", surface: "#FFFFFF", ink: "#1B1B1F", muted: "#5F5D57", accent: "#C2410C", font: "Inter" };

export const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const r = (n) => Math.round(n * 1000) / 1000;
// JSON placed inside a <script> tag: "</script>" in the data must not close it.
export const inlineJson = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

export function brandOf(input = {}) {
  const brand = { ...DEFAULT_BRAND, ...input };
  for (const key of ["background", "surface", "ink", "muted", "accent"])
    if (!/^#[0-9a-f]{6}$/i.test(brand[key])) throw new Error(`brand.${key} must be a #RRGGBB color, got "${brand[key]}"`);
  if (!/^[\w -]+$/.test(brand.font)) throw new Error(`brand.font must be a plain font name, got "${brand.font}"`);
  return brand;
}

export function sizeOf(format = "16:9") {
  if (!SIZES[format]) throw new Error(`format must be one of ${Object.keys(SIZES).join(", ")}, got "${format}"`);
  return SIZES[format];
}

export function writeProject(dir, { title, width, height, duration, brand, css, body, script }) {
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(
    join(dir, "hyperframes.json"),
    JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } }, null, 2) + "\n",
  );
  writeFileSync(
    join(dir, "index.html"),
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${width}, height=${height}">
<title>${esc(title)}</title>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>
* { box-sizing: border-box; margin: 0; }
html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${brand.background}; }
#root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; background: ${brand.background}; color: ${brand.ink}; font-family: "${brand.font}", sans-serif; }
.scene { position: absolute; inset: 0; }
${css}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${r(duration)}" data-width="${width}" data-height="${height}">
${body}
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${script}
window.__timelines["main"] = tl;
</script>
</body>
</html>
`,
  );
}

export function hyperframes(dir, args) {
  const run = spawnSync("npx", ["--yes", HYPERFRAMES, ...args], { cwd: dir, stdio: "inherit", shell: process.platform === "win32" });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`hyperframes ${args[0]} failed (exit ${run.status})`);
}

// --check and --render, the same in every command that builds a video.
export function finish(dir, flags, name) {
  if (flags.has("--check") || flags.has("--render")) hyperframes(dir, ["check"]);
  if (flags.has("--render")) {
    hyperframes(dir, ["render", "--output", `${name}.mp4`]);
    console.log(`\nVideo: ${join(dir, `${name}.mp4`)}`);
  } else console.log(`Project: ${dir}\nNext: add --check, then --render`);
}

export function cli(usage) {
  const argv = process.argv.slice(2);
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const args = argv.filter((a) => !a.startsWith("--"));
  if (!args.length || flags.has("--help")) {
    console.log(usage);
    process.exit(args.length ? 0 : 1);
  }
  return { args, flags };
}

// An AI avatar says each line, through HeyGen's API. HeyGen charges for every clip, so none is ordered twice.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

async function call(path, options = {}) {
  const key = process.env.HEYGEN_API_KEY;
  if (!key) throw new Error("Set HEYGEN_API_KEY in your environment to use an avatar. Don't write it in channel.json.");
  const res = await fetch(`${process.env.HEYGEN_BASE_URL || "https://api.heygen.com"}${path}`, { ...options, headers: { "x-api-key": key, "content-type": "application/json" }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HeyGen answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()).data;
}

export const avatars = () => call("/v3/avatars/looks?limit=50");

// Returns the clip's file name in `dir`. The order's id is saved first: if this stops halfway, the next run collects the same clip.
export async function avatarClip({ avatar, text, format, resolution, dir, every = 10000 }) {
  if (text.length > 5000) throw new Error("HeyGen takes up to 5,000 characters per scene. Split the scene.");
  const request = { type: "avatar", avatar_id: avatar.id, script: text, aspect_ratio: format, resolution, ...(avatar.voice && { voice_id: avatar.voice }) };
  const name = `avatar-${createHash("sha1").update(JSON.stringify(request)).digest("hex").slice(0, 10)}.mp4`;
  const file = join(dir, name);
  if (existsSync(file)) return name;
  const order = `${file}.id`;
  if (!existsSync(order)) writeFileSync(order, (await call("/v3/videos", { method: "POST", body: JSON.stringify(request) })).video_id);
  const id = readFileSync(order, "utf8");
  for (const end = Date.now() + 36e5; Date.now() < end; await wait(every)) {
    const v = await call(`/v3/videos/${id}`);
    if (v.status === "failed") {
      rmSync(order);
      throw new Error(`HeyGen couldn't make the clip: ${v.failure_message ?? v.failure_code ?? "no reason given"}`);
    }
    if (v.status !== "completed") continue;
    const res = await fetch(v.video_url);
    if (!res.ok) throw new Error(`The avatar clip couldn't be downloaded (${res.status}). Run make again: it won't be ordered twice.`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    rmSync(order);
    return name;
  }
  throw new Error("HeyGen is still working on the clip. Run make again later: it won't be ordered twice.");
}

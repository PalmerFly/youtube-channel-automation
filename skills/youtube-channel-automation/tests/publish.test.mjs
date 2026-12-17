// The whole publishing path against a local stand-in for the YouTube API. It never touches the real one.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const cli = new URL("../scripts/channel.mjs", import.meta.url).pathname;

test("approve, publish, survive a cut, never upload twice, report", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "yt-"));
  const seen = { starts: 0, bytes: [], resource: null, thumbs: 0, captions: 0, thumbFails: 1 };
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    const chunks = [];
    let cut = false;
    const send = (code, body, headers = {}) => res.writeHead(code, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
    req.on("data", (c) => {
      chunks.push(c);
      if (url.pathname === "/session" && !seen.cut && !req.headers["content-range"].startsWith("bytes */")) { seen.cut = cut = true; seen.bytes.push(c); req.destroy(); }
    });
    req.on("error", () => {});
    req.on("end", () => {
      if (cut) return;
      const body = Buffer.concat(chunks);
      const total = () => seen.bytes.reduce((n, b) => n + b.length, 0);
      if (url.pathname === "/token") return send(200, { access_token: "test" });
      assert.equal(req.headers.authorization, "Bearer test");
      if (url.pathname.endsWith("/channels")) return send(200, { items: [{ id: "UC1", snippet: { title: "Test" }, statistics: { subscriberCount: "5" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] });
      if (url.pathname === "/upload/youtube/v3/videos") { seen.starts++; seen.resource = JSON.parse(body); return send(200, {}, { location: `${base}/session` }); }
      if (url.pathname === "/session") {
        if (req.headers["content-range"].startsWith("bytes */")) return res.writeHead(308, { range: `bytes=0-${total() - 1}` }).end();
        assert.equal(+/bytes (\d+)-/.exec(req.headers["content-range"])[1], total());
        seen.bytes.push(body);
        return send(200, { id: "vid1" });
      }
      if (url.pathname.endsWith("/thumbnails/set")) return seen.thumbFails-- > 0 ? send(403, { error: { message: "not yet" } }) : (seen.thumbs++, send(200, {}));
      if (url.pathname === "/upload/youtube/v3/captions") { seen.captions++; assert.match(body.toString(), /"videoId":"vid1"/); return send(200, {}); }
      if (url.pathname.endsWith("/playlistItems")) return send(200, { items: [{ contentDetails: { videoId: "vid1" } }] });
      if (url.pathname.endsWith("/videos")) return send(200, { items: [{ id: "vid1", status: { ...seen.resource.status, ...(url.searchParams.get("part") !== "status" && { privacyStatus: "public" }) }, snippet: { title: "T", publishedAt: "2026-01-01T00:00:00Z" }, statistics: { viewCount: "7" }, contentDetails: { duration: "PT20S" } }] });
      send(404, {});
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.close(); rmSync(tmp, { recursive: true }); });

  const home = join(tmp, "home");
  const ch = join(tmp, "my-channel");
  const env = { ...process.env, YOUTUBE_API_TEST_URL: base, YOUTUBE_AUTOMATION_HOME: home };
  const run = (...a) => promisify(execFile)("node", [cli, ...a], { env }).then((r) => r.stdout, (e) => Promise.reject(new Error(e.stderr)));
  mkdirSync(home);
  writeFileSync(join(home, "client.json"), JSON.stringify({ installed: { client_id: "x" } }));
  writeFileSync(join(home, "token-my-channel.json"), JSON.stringify({ refresh_token: "x" }));

  await run("init", ch);
  await run("new", ch, "one");
  const dir = join(ch, "videos", "one");
  spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:d=2", "-b:v", "4M", join(dir, "video.mp4")]);
  writeFileSync(join(dir, "thumb.jpg"), "jpg");
  writeFileSync(join(dir, "c.srt"), "1\n00:00:00,000 --> 00:00:01,000\nHi\n");
  const file = join(dir, "video.json");
  const set = (o) => writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), ...o }));
  set({ title: "One", description: "d", madeForKids: false, syntheticMedia: false, video: "video.mp4", thumbnail: "thumb.jpg", captions: "c.srt" });

  await assert.rejects(run("publish", ch, "one"), /Not approved/);
  await run("approve", ch, "one");
  set({ title: "One, changed" });
  await assert.rejects(run("publish", ch, "one"), /changed since/);
  await run("approve", ch, "one");
  assert.match(await run("publish", ch, "one", "--dry-run"), /Nothing was uploaded/);
  assert.equal(seen.starts, 0);
  await assert.rejects(run("publish", ch, "one"), /not to this folder's channel/);
  const c = JSON.parse(readFileSync(join(ch, "channel.json")));
  writeFileSync(join(ch, "channel.json"), JSON.stringify({ ...c, youtubeChannelId: "UC1" }));

  await assert.rejects(run("publish", ch, "one"), /thumbnail: YouTube answered 403/);
  assert.match(await run("publish", ch, "one"), /private, public /);
  await assert.rejects(run("publish", ch, "one"), /Already uploaded/);
  assert.equal(seen.starts, 1);
  assert.equal(seen.thumbs, 1);
  assert.equal(seen.captions, 1);
  assert.equal(seen.resource.status.privacyStatus, "private");
  assert.ok(new Date(seen.resource.status.publishAt) > new Date());
  assert.deepEqual(Buffer.concat(seen.bytes), readFileSync(join(dir, "video.mp4")));
  assert.match(await run("report", ch), /\| 7 \|/);
});

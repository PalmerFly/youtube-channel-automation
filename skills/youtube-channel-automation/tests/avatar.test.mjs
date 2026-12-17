// The avatar's clips against a local stand-in for HeyGen. No clip may ever be paid twice.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { avatarClip } from "../scripts/avatar.mjs";

test("a clip is ordered once, even after a cut, and a failed one can be ordered again", async (t) => {
  let orders = 0, checks = 0, mode = "cut", body;
  const server = createServer(async (req, res) => {
    const send = (data) => res.end(JSON.stringify({ data }));
    if (req.url === "/clip") return res.end("mp4");
    assert.equal(req.headers["x-api-key"], "test");
    if (req.method === "POST") { orders++; body = JSON.parse((await Array.fromAsync(req)).join("")); return send({ video_id: "v1" }); }
    if (mode === "cut") { res.statusCode = 500; return res.end("down"); }
    if (mode === "fail") return send({ status: "failed", failure_message: "no credit" });
    send(++checks < 2 ? { status: "processing" } : { status: "completed", video_url: `${process.env.HEYGEN_BASE_URL}/clip` });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  process.env.HEYGEN_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.HEYGEN_API_KEY = "test";
  const dir = mkdtempSync(join(tmpdir(), "avatar-"));
  const clip = (text) => avatarClip({ avatar: { id: "look" }, text, format: "9:16", resolution: "1080p", dir, every: 1 });

  await assert.rejects(clip("Hello."), /500/);
  mode = "ok";
  const name = await clip("Hello.");
  assert.equal(await clip("Hello."), name);
  assert.equal(orders, 1);
  assert.equal(readFileSync(join(dir, name), "utf8"), "mp4");
  assert.deepEqual(readdirSync(dir), [name]);
  assert.deepEqual(body, { type: "avatar", avatar_id: "look", script: "Hello.", aspect_ratio: "9:16", resolution: "1080p" });
  mode = "fail";
  await assert.rejects(clip("Bye."), /no credit/);
  await assert.rejects(clip("Bye."), /no credit/);
  assert.equal(orders, 3);
  delete process.env.HEYGEN_API_KEY;
  await assert.rejects(clip("New."), /HEYGEN_API_KEY/);
});

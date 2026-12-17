import test from "node:test";
import assert from "node:assert/strict";
import { checkVideo, fingerprint, isoSeconds, nextSlot, overlap, score, tagLength } from "../scripts/rules.mjs";
import { captions } from "../scripts/video.mjs";

const ok = { title: "Why 1900 wasn't a leap year", description: "d", tags: ["a b", "c"], madeForKids: false, syntheticMedia: false, facts: [{ text: "1900 was not a leap year", source: "https://example.com" }] };

test("a complete video passes", () => assert.deepEqual(checkVideo(ok, { scenes: [{ text: "1900" }] }), []));
test("limits, missing answers and unknown numbers are caught", () => {
  const bad = checkVideo({ title: "x".repeat(101), description: "<b>", tags: ["y".repeat(501)] }, { scenes: [{ say: "It took 1,582 days." }] }).join("\n");
  for (const s of ["100", "< or >", "500", "madeForKids", "syntheticMedia", "1582"]) assert.match(bad, new RegExp(s));
});
test("tags count separators and quotes", () => assert.equal(tagLength(["a b", "c"]), 7));
test("near copies are refused", () => {
  const s = { scenes: [{ say: "the year the seasons follow lasts a bit more than that" }] };
  assert.equal(overlap("one two three four", "one two three four"), 1);
  assert.match(checkVideo(ok, s, [{ slug: "old", script: s }]).join(), /100% of the script repeats old/);
});
test("an approval covers the words and the files", () => {
  const a = fingerprint(ok, ["mp4"]);
  assert.equal(a, fingerprint({ ...ok, publishAt: "later" }, ["mp4"]));
  assert.notEqual(a, fingerprint({ ...ok, title: "Other" }, ["mp4"]));
  assert.notEqual(a, fingerprint(ok, ["mp5"]));
});
test("slots respect the time zone, daylight saving and taken slots", () => {
  const tz = "America/New_York";
  const from = new Date("2026-03-03T12:00:00Z");
  const a = nextSlot(["Tue 17:00"], tz, [], from);
  assert.equal(a.toISOString(), "2026-03-03T22:00:00.000Z");
  assert.equal(nextSlot(["Tue 17:00"], tz, [a.toISOString()], from).toISOString(), "2026-03-10T21:00:00.000Z");
  assert.equal(nextSlot(["Wed 00:30"], "Asia/Tokyo", [], from).toISOString(), "2026-03-03T15:30:00.000Z");
  assert.throws(() => nextSlot(["Tuesday 5pm"], tz));
});
test("videos are compared with their own kind, after a week", () => {
  const v = (views, seconds, day) => ({ views, seconds, published: `2026-01-${day}` });
  const r = score([v(100, 600, "01"), v(200, 600, "02"), v(400, 600, "03"), v(9000, 30, "01"), v(50, 600, "30")], new Date("2026-02-01"));
  assert.equal(r[0].times, 2);
  assert.equal(r.find((x) => x.views === 9000).times, null);
  assert.equal(r.find((x) => x.views === 50).times, null);
});
test("durations", () => assert.equal(isoSeconds("PT1H2M3S"), 3723));
test("captions keep the words and the timing", () => {
  const srt = captions([{ text: "The year lasts 365.2422 days. So we add a day, but not always, because that would be slightly too much.", at: 0.25, length: 6 }]);
  assert.match(srt, /^1\n00:00:00,250 --> /);
  assert.match(srt, /365\.2422/);
  assert.match(srt, /--> 00:00:06,250\n[^\n]*\n$/);
  assert.equal(srt.split("\n").filter((l) => l && !/^\d+$|-->/.test(l)).join(" "), "The year lasts 365.2422 days. So we add a day, but not always, because that would be slightly too much.");
});

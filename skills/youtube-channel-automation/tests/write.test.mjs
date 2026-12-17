// Ideas and drafts against a local stand-in for the AI provider and for the source page.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { draft, ideas } from "../scripts/write.mjs";

test("only facts quoted from the source survive", async (t) => {
  let asked;
  const reply = {
    ideas: [{ title: "T", question: "Q", why: "W" }],
    title: "Leap years", description: "D", tags: ["a"],
    facts: [
      { text: "1900 was not a leap year", quote: "1900 is not a leap year", source: 1 },
      { text: "It lasts 400 days", quote: "1900 is not a leap year", source: 1 },
      { text: "Invented", quote: "never said", source: 1 },
      { text: "No such source", quote: "x", source: 9 },
    ],
    scenes: [{ type: "title", text: "1900" }],
  };
  const server = createServer(async (req, res) => {
    if (req.url === "/page") return res.end("<script>var x = 'ignore me'</script><p>1900 is&nbsp;not a <b>leap</b> year.</p>");
    asked = { url: req.url, auth: req.headers.authorization, body: JSON.parse((await Array.fromAsync(req)).join("")) };
    res.end(JSON.stringify({ choices: [{ message: { content: "```json\n" + JSON.stringify(reply) + "\n```" } }] }));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.AI_BASE_URL = base;
  process.env.OPENAI_API_KEY = "test";
  const c = { language: "en", ai: { provider: "openai", model: "m" } };

  const d = await draft(c, "leap years", [`${base}/page`]);
  assert.deepEqual(d.texts.facts.map((f) => f.text), ["1900 was not a leap year"]);
  assert.equal(d.dropped.length, 3);
  assert.match(d.texts.description, /Sources:\nhttp/);
  assert.equal(asked.url, "/chat/completions");
  assert.equal(asked.auth, "Bearer test");
  assert.doesNotMatch(asked.body.messages[1].content, /ignore me/);
  assert.equal((await ideas(c, [], "")).length, 1);
  await assert.rejects(ideas({ language: "en" }, [], ""), /Set "ai"/);
  delete process.env.OPENAI_API_KEY;
  await assert.rejects(ideas(c, [], ""), /OPENAI_API_KEY/);
});

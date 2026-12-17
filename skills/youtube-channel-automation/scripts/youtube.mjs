// The official YouTube Data API, with your own Google OAuth client. No other service is involved.
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";

const HOME = process.env.YOUTUBE_AUTOMATION_HOME || join(homedir(), ".config", "youtube-channel-automation");
// Tests point this at a local server. Any other address is refused, so a token can't be sent elsewhere.
const FAKE = process.env.YOUTUBE_API_TEST_URL;
if (FAKE && !/^http:\/\/127\.0\.0\.1:\d+$/.test(FAKE)) throw new Error("YOUTUBE_API_TEST_URL only accepts http://127.0.0.1:<port>");
const API = FAKE || "https://youtube.googleapis.com";
const TOKEN = FAKE ? `${FAKE}/token` : "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";

const clientFile = join(HOME, "client.json");
const tokenFile = (id) => join(HOME, `token-${id.replace(/[^\w-]/g, "_")}.json`);

function client() {
  if (!existsSync(clientFile)) throw new Error(`Save your Google OAuth client (type: Desktop app) as ${clientFile}\nSteps: https://github.com/PalmerFly/youtube-channel-automation/blob/main/docs/connect-youtube-api.md`);
  const c = JSON.parse(readFileSync(clientFile, "utf8"));
  if (!c.installed) throw new Error("client.json must be an OAuth client of type Desktop app");
  return c.installed;
}

async function token(params) {
  const res = await fetch(TOKEN, { method: "POST", body: new URLSearchParams(params) });
  const j = await res.json();
  if (!res.ok) throw new Error(`Google sign-in: ${j.error_description || j.error}. Run "connect" again.`);
  return j;
}

// Opens Google's own sign-in page; this program never sees the password.
export async function connect(id) {
  const c = client();
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(16).toString("hex");
  const server = createServer();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const redirect = `http://127.0.0.1:${server.address().port}`;
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: c.client_id, redirect_uri: redirect, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", state, code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url") })}`;
  console.log(`Open this address and choose the channel:\n\n${url}\n`);
  const code = await new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error("Nobody signed in within 5 minutes")), 300000);
    server.on("request", (req, res) => {
      const q = new URL(req.url, redirect).searchParams;
      if (q.get("state") !== state) return res.writeHead(404).end();
      res.setHeader("content-type", "text/plain");
      res.end(q.get("code") ? "Connected. You can close this tab." : "Not connected.");
      clearTimeout(timer);
      q.get("code") ? ok(q.get("code")) : no(new Error(`Google answered: ${q.get("error")}`));
    });
  }).finally(() => { server.close(); server.closeAllConnections(); });
  const t = await token({ client_id: c.client_id, client_secret: c.client_secret ?? "", code, code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirect });
  mkdirSync(HOME, { recursive: true, mode: 0o700 });
  writeFileSync(tokenFile(id), JSON.stringify({ refresh_token: t.refresh_token }), { mode: 0o600 });
  return open(id);
}

export async function open(id) {
  if (!existsSync(tokenFile(id))) throw new Error('This channel isn\'t connected yet. Run "connect" first.');
  const c = client();
  const { refresh_token } = JSON.parse(readFileSync(tokenFile(id), "utf8"));
  const { access_token } = await token({ client_id: c.client_id, client_secret: c.client_secret ?? "", refresh_token, grant_type: "refresh_token" });
  const auth = { authorization: `Bearer ${access_token}` };

  async function call(path, params, init = {}) {
    const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { ...init, headers: { ...auth, ...init.headers } });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}: ${(await res.json().catch(() => null))?.error?.message ?? res.statusText}`);
    return res;
  }
  const get = async (what, params) => (await call(`/youtube/v3/${what}`, params)).json();

  return {
    async channel() {
      const c = (await get("channels", { part: "snippet,statistics,contentDetails", mine: "true" })).items?.[0];
      if (!c) throw new Error("This Google account has no YouTube channel");
      return c;
    },

    async uploads(playlistId, limit = 200) {
      const ids = [];
      let pageToken = "";
      do {
        const p = await get("playlistItems", { part: "contentDetails", playlistId, maxResults: 50, ...(pageToken && { pageToken }) });
        ids.push(...p.items.map((i) => i.contentDetails.videoId));
        pageToken = p.nextPageToken ?? "";
      } while (pageToken && ids.length < limit);
      const out = [];
      for (let i = 0; i < ids.length; i += 50) out.push(...(await get("videos", { part: "snippet,statistics,contentDetails,status", id: ids.slice(i, i + 50).join(",") })).items);
      return out;
    },

    // Resumable upload: after a cut it asks YouTube how much arrived and goes on from there.
    async upload(file, resource, log = () => {}) {
      const size = statSync(file).size;
      const start = await call("/upload/youtube/v3/videos", { uploadType: "resumable", part: "snippet,status" }, {
        method: "POST", body: JSON.stringify(resource),
        headers: { "content-type": "application/json", "x-upload-content-length": String(size), "x-upload-content-type": "video/mp4" },
      });
      const session = start.headers.get("location");
      let from = 0;
      for (let tries = 0; tries < 6; tries++) {
        if (tries) {
          await new Promise((ok) => setTimeout(ok, FAKE ? 10 : 2 ** tries * 1000));
          const s = await fetch(session, { method: "PUT", headers: { ...auth, "content-range": `bytes */${size}` } }).catch(() => null);
          if (s?.ok) return s.json();
          if (s?.status === 308) from = s.headers.get("range") ? +s.headers.get("range").split("-")[1] + 1 : 0;
          else continue;
          log(`Upload cut; going on from ${Math.round((from / size) * 100)}%`);
        }
        const res = await fetch(session, {
          method: "PUT", duplex: "half", body: createReadStream(file, { start: from }),
          headers: { ...auth, "content-length": String(size - from), "content-range": `bytes ${from}-${size - 1}/${size}` },
        }).catch(() => null);
        if (res?.ok) return res.json();
        if (res && res.status < 500 && res.status !== 308) throw new Error(`YouTube refused the video (${res.status}): ${(await res.json().catch(() => null))?.error?.message ?? ""}`);
      }
      throw new Error("The upload kept failing. Look in YouTube Studio before trying again: the video may be there.");
    },

    thumbnail: (videoId, file) => call("/upload/youtube/v3/thumbnails/set", { videoId }, { method: "POST", body: readFileSync(file), headers: { "content-type": file.endsWith(".png") ? "image/png" : "image/jpeg" } }),

    captions(videoId, file, language) {
      const b = `part-${randomBytes(12).toString("hex")}`;
      const body = `--${b}\r\ncontent-type: application/json\r\n\r\n${JSON.stringify({ snippet: { videoId, language, name: "" } })}\r\n--${b}\r\ncontent-type: application/octet-stream\r\n\r\n${readFileSync(file, "utf8")}\r\n--${b}--\r\n`;
      return call("/upload/youtube/v3/captions", { uploadType: "multipart", part: "snippet" }, { method: "POST", body, headers: { "content-type": `multipart/related; boundary=${b}` } });
    },

    status: async (id) => (await get("videos", { part: "status", id })).items?.[0]?.status,
  };
}

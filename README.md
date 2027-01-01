# YouTube Channel Automation: open source and self-hosted

YouTube Channel Automation is an open-source, self-hosted AI YouTube channel manager: it runs a channel from your own computer, from the idea to the report, for long videos and Shorts. It proposes topics, writes scripts from your sources, makes videos with an AI voice or an AI avatar, creates the thumbnails, and uploads and schedules them on YouTube after you approve. Then it compares each video with the rest of your channel to choose what comes next.

It works with OpenAI, Gemini, Claude, OpenRouter, DeepSeek and local models with Ollama. The voice, the captions, the thumbnail and the video are made on your computer, so you only pay for the AI that writes. The AI avatar is optional and uses your HeyGen account. You can also bring your own MP4s.

[Quickstart](#quickstart) · [What it automates](#what-it-automates) · [AI providers](#ai-providers) · [AI avatar](#ai-avatar) · [Compare with other tools](#compare-with-other-open-source-tools) · [Roadmap](#roadmap) · [Guides](#guides) · [FAQ](#faq)

![Example video made by YouTube Channel Automation: animated text explains why 1900 was not a leap year](docs/example.gif)

This is the [example channel](skills/youtube-channel-automation/examples/calendar-facts) in this repo. Its video lasts 34 seconds, with a voice and captions made on the computer.

## Quickstart

You need Node 22+ and `ffmpeg`. The AI voice also needs Python with `kokoro-onnx` and `soundfile`; without it, add `--no-voice` to `make`, or set `"voice": null` in `channel.json`, and the videos are silent.

**See it work first.** This makes the example video without sound, with no keys, no Python and no YouTube account:

```bash
npm install -g github:PalmerFly/youtube-channel-automation
git clone https://github.com/PalmerFly/youtube-channel-automation.git
yt-channel make youtube-channel-automation/skills/youtube-channel-automation/examples/calendar-facts leap-years --render --no-voice
```

**Then start your own channel:**

1. Create it, and fill in `channel.json` with its subject, its publishing times and your [AI provider](#ai-providers):

   ```bash
   yt-channel init my-channel
   ```

2. Get five topics and draft a video from a source you trust:

   ```bash
   yt-channel ideas my-channel
   yt-channel write my-channel leap-years --topic="Why 1900 wasn't a leap year" --source=https://aa.usno.navy.mil/faq/leap_years
   ```

   Add `--short` for a vertical Short, or `--minutes=8` for a long video.

3. Read `script.json`, answer `madeForKids` and `syntheticMedia` in `video.json`, then make the video and check it:

   ```bash
   yt-channel make my-channel leap-years --render
   yt-channel check my-channel leap-years
   ```

4. [Connect your YouTube channel](docs/connect-youtube-api.md), watch the video, and send it:

   ```bash
   yt-channel approve my-channel leap-years
   yt-channel publish my-channel leap-years
   ```

## What it automates

| Step | What happens | What you do |
| --- | --- | --- |
| **Topics** | Five ideas from your subjects and your channel's results | Choose one |
| **Script** | A Short or up to 20 minutes, written scene by scene from the sources you give it | Read it |
| **Video** | Animated text, your images, captions, and a local AI voice or an AI avatar | Watch it, or use your own MP4 |
| **Thumbnail** | A few big words in your channel's colors, with the avatar or your image | Keep it, or use your own |
| **Title, description and tags** | Written with the script and checked against YouTube's limits | Read them |
| **Approval** | Records exactly what you approved; any later change cancels it | Say yes |
| **Upload and schedule** | Uploaded as private, set to go public at your next free slot | Nothing |
| **Report** | Views of each video against your channel's median | Decide what comes next |

## How it works

A channel is a folder. `channel.json` holds its subjects, voice, colors and publishing times; each video has its own folder with a script, its texts and its files.

```
my-channel/
├── channel.json          "slots": ["Tue 17:00", "Fri 17:00"]
├── videos/
│   └── leap-years/       script.json, video.json, video.mp4, captions.srt, thumbnail.jpg
└── report.md
```

`status` says what each video needs next:

```
$ yt-channel status my-channel
Calendar Facts: 1 video
- leap-years: watch it and approve it
Next free slot: Fri, 18 Dec 2026, 17:00 (America/New_York). Not uploaded yet: 1.
```

All the commands are in `yt-channel --help`, and the fields of each file in [SKILL.md](skills/youtube-channel-automation/SKILL.md).

## AI providers

Choose who writes the topics and scripts in `channel.json`, and put the key in your environment:

```json
"ai": { "provider": "openrouter", "model": "the model's id" }
```

| Provider | `provider` | Key |
| --- | --- | --- |
| OpenAI | `openai` | `OPENAI_API_KEY` |
| Google Gemini | `gemini` | `GEMINI_API_KEY` |
| Anthropic Claude | `anthropic` | `ANTHROPIC_API_KEY` |
| OpenRouter | `openrouter` | `OPENROUTER_API_KEY` |
| DeepSeek | `deepseek` | `DEEPSEEK_API_KEY` |
| Ollama, on your computer | `ollama` | None |

For another service with an OpenAI-compatible API, choose `openai` and set `AI_BASE_URL`.

### Use it from Claude Code or another AI agent

The repository is also an agent skill, so a coding agent can do the research and the writing without an API key of its own:

```bash
npx skills add PalmerFly/youtube-channel-automation
```

Or from npm, in your project's folder (it copies the skill into `.claude/` and never overwrites a file you changed):

```bash
npx youtube-channel-automation
```

Then ask: "Set up a YouTube channel about the history of everyday objects and make the first video".

## AI avatar

An AI avatar can present your videos. It fills the screen in `avatar` scenes and stays in a corner while the text is on screen.

1. Put your [HeyGen](https://www.heygen.com) API key in `HEYGEN_API_KEY` and list your avatars:

   ```bash
   yt-channel avatars my-channel
   ```

2. Choose one in `channel.json`:

   ```json
   "avatar": { "id": "the avatar's id" }
   ```

The next videos use it. HeyGen charges for what the avatar says, so clips are only ordered when you add `--render`, and an unchanged line is never ordered again. For a video without it, write `"avatar": false` in its `script.json`.

## Built to avoid mass-produced videos

YouTube doesn't let channels earn money from [mass-produced or repetitive videos](https://support.google.com/youtube/answer/1311392). So this tool has limits on purpose:

- **Nothing is uploaded without your approval** of that exact video.
- **Facts are checked word for word against their source.** A number without a source doesn't pass.
- **A script that repeats more than 30% of another one is refused.**
- **You answer two questions per video:** is it made for kids, and does it show realistic AI-generated content?

These checks don't guarantee that YouTube will accept a channel for monetization.

## Compare with other open-source tools

| Tool | What it's best at | How you use it | Needs | License |
| --- | --- | --- | --- | --- |
| **YouTube Channel Automation** | A small channel, with sources and your approval for each video | Command line or an AI agent | One AI provider, cloud or local. HeyGen for the avatar | MIT |
| [YouTube Automation Agent](https://github.com/darkzOGx/youtube-automation-agent) | The most features: web dashboard, several channels, AI images and clips, dubbing, comments | Web dashboard, command line or MCP | A text and a voice provider, cloud or local | MIT |
| [TubeAssistant](https://github.com/metiutek/tube-assistant) | Daily videos with stock footage and no review | Telegram | OpenRouter and Pexels keys, Telegram bot | MIT |
| [Fully Automated YouTube Channel](https://github.com/muratali016/Fully-Automated-YouTube-Channel) | A simple project to learn from or adapt | Python code | See its README | MIT |

Checked on 17 December 2026 in each project's README.

**Choose another tool if** you want a web dashboard, stock footage, AI-generated clips or dubbing. More detail in [open-source YouTube automation tools compared](docs/open-source-youtube-automation-tools.md).

## Roadmap

None of this exists yet. If you need one of these, [open an issue](https://github.com/PalmerFly/youtube-channel-automation/issues) or add a thumbs up to it: what people ask for comes first.

- Stock footage and AI-generated images in the videos.
- Several thumbnails to choose from, and AI-generated backgrounds for them.
- A web dashboard.
- Click-through rate and retention in the report.

## Guides

- [How to automate a YouTube channel](docs/how-to-automate-a-youtube-channel.md)
- [How to connect the YouTube API to upload videos](docs/connect-youtube-api.md)
- [How to make YouTube Shorts automatically](docs/how-to-make-youtube-shorts-automatically.md)
- [Open-source YouTube automation tools compared](docs/open-source-youtube-automation-tools.md)

What changed in each version is in the [changelog](CHANGELOG.md).

## FAQ

### Can I automate a YouTube channel for free?

Almost. This tool is free and open source, the voice and the video are made on your computer, and the YouTube API is free within its daily limit. The AI that writes is paid unless you use a local model with Ollama, and so is the optional avatar.

### Is it an AI YouTube channel manager?

Yes, for making and publishing videos: it proposes topics, writes scripts, makes the videos, schedules the uploads and reports their views. It doesn't answer comments, and each channel has its own folder instead of one shared dashboard.

### Can it run a faceless YouTube channel?

Yes. Without an avatar, the videos are animated text with a voice, so nobody appears on camera.

### Does it upload videos without asking me?

No. The upload stops if you haven't approved that video, or if the video or its texts changed afterwards.

### Can I use my own videos?

Yes. Put the MP4 in the video's folder and write its name in `video.json`. Checks, approval, scheduling and reports work the same.

### Is YouTube automation allowed?

Uploading and scheduling through the official API is allowed. What YouTube limits is the content: mass-produced, repetitive videos can't be monetized.

### Where are my keys stored?

The keys of your AI provider and HeyGen stay in your environment. YouTube's are in `~/.config/youtube-channel-automation`, outside your project, so they don't end up in a repository. Each key is only sent to its own service. The YouTube permission it asks for lets an app manage your channel's videos; this one uploads, adds captions and a thumbnail, and reads your numbers. It has no command to delete anything.

### Does it make both long videos and YouTube Shorts?

Yes. `write --short` drafts a vertical video of under a minute, and `write --minutes=8` drafts a longer one, up to 20 minutes. A long video needs enough material in its sources.

### Does it run on Windows or Linux?

It should, because it only needs Node, `ffmpeg` and Python. It has only been tested on macOS.

## Limits

- The videos are animated text and your own images. They have no footage or music. The only presenter is the AI avatar.
- The report uses public figures: views, likes and comments. It doesn't have click-through rate or retention.
- The thumbnail is one simple design. You can put your own image in its place.
- This is the first version. Uploading, the AI providers and HeyGen's avatars are tested with local stand-ins, not with each real service. Keep your first video private and check it in YouTube Studio.

## License

MIT. Videos are rendered with [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache 2.0). This project isn't affiliated with YouTube, Google, HeyGen or any AI provider.

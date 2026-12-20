# How to make YouTube Shorts automatically

To make YouTube Shorts automatically, let a tool draft the script from a source, make the vertical video with a voice and captions, and upload it at a fixed time, and keep two things for yourself: the topic and the yes before it goes out. This guide shows each step with the free, open-source tool in this repository.

## What a Short needs

| | A Short | A long video |
| --- | --- | --- |
| Format | Vertical, 9:16 (1080 × 1920) | Horizontal, 16:9 (1920 × 1080) |
| Script | 4 to 6 scenes, 90 to 120 spoken words | About 140 words a minute, up to 20 minutes |
| First seconds | The answer or the surprise, straight away | Room for context |
| Captions | Essential: many people watch without sound | Useful |

YouTube counts vertical videos of up to 3 minutes as Shorts. A script of 90 to 120 words usually lasts under a minute.

## 1. Pick a topic that fits in one fact

A Short works when it answers one question. "Why 1900 wasn't a leap year" fits; "the history of the calendar" doesn't. Ask for ideas from your channel's subjects and choose one:

```bash
yt-channel ideas my-channel
```

## 2. Write it from a source

```bash
yt-channel write my-channel leap-years --short --topic="Why 1900 wasn't a leap year" --source=https://aa.usno.navy.mil/faq/leap_years
```

`--short` asks for a vertical script of 4 to 6 scenes. Later, every fact is checked word for word against the source, and a number without a source doesn't pass. Read `script.json` before going on: this is where the point of view is decided.

## 3. Make the video

```bash
yt-channel make my-channel leap-years --render
```

The video is animated text with captions and a voice, both made on your computer, so only the AI that writes the script costs money, and not even that with a local model in Ollama. With an [AI avatar](../README.md#ai-avatar), the presenter appears in vertical too. You can also put your own vertical MP4 in the video's folder instead.

## 4. Check, approve and schedule

```bash
yt-channel check my-channel leap-years
yt-channel approve my-channel leap-years
yt-channel publish my-channel leap-years
```

`check` looks at the title and tags against YouTube's limits, the facts against their sources, and repetition against your other videos. `approve` records exactly what you watched: if anything changes afterwards, the approval is cancelled. `publish` uploads the video as private and sets it to go public at your channel's next free slot. You need to [connect the YouTube API](connect-youtube-api.md) once.

## 5. Compare Shorts with Shorts

```bash
yt-channel report my-channel
```

The report compares each video with your channel's median and never mixes videos of up to 3 minutes with longer ones, because Shorts and long videos get very different numbers. Wait a week before judging a Short, and look for something that repeats across several videos rather than one lucky result.

## Avoid mass-produced Shorts

Shorts are quick to make, which is why channels full of near-identical ones are common. YouTube doesn't let channels earn money from [mass-produced or repetitive content](https://support.google.com/youtube/answer/1311392). This tool refuses a script that repeats more than 30% of another one, and asks you whether each video is made for kids and whether it shows realistic AI-generated content. That doesn't guarantee monetization: what helps most is a clear point of view in every video.

Back to [YouTube channel automation](../README.md).

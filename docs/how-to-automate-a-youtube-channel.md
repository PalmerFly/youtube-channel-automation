# How to automate a YouTube channel

To automate a YouTube channel, automate the repeated work (first drafts, captions, checks, uploading, scheduling and reports) and keep three decisions for yourself: the topic, the point of view and the final yes. This guide goes step by step. The commands use the free tool in this repository, but the order works with any tool.

## 1. Decide what stays human

| Automate | Decide yourself |
| --- | --- |
| Looking for topics and sources | Which topic is worth a video |
| First draft of the script | What you think about it |
| Voice, captions, editing | Whether the video is good |
| Checking limits and dates | Title and thumbnail |
| Uploading at a fixed time | The yes before it goes out |

This isn't only about quality. YouTube doesn't let channels monetize [mass-produced or repetitive content](https://support.google.com/youtube/answer/1311392), and names AI videos made from generic templates.

## 2. Define the channel in one file

Write the subject, the audience, what to avoid and the publishing times. It keeps ideas from drifting after ten videos.

```json
{
  "name": "Calendar Facts",
  "about": "Why dates, clocks and calendars work the way they do.",
  "audience": "Curious people with no background in astronomy",
  "topics": ["leap years", "time zones", "calendar reforms"],
  "avoid": ["horoscopes"],
  "timeZone": "America/New_York",
  "slots": ["Tue 17:00", "Fri 17:00"]
}
```

Start with one slot a week. A slot you can't fill pushes you to publish weaker videos.

## 3. Write the script from sources

Collect the facts first, each with its link, and write the script from them. With the tool, you give it the links:

```bash
yt-channel write my-channel leap-years --topic="Why 1900 wasn't a leap year" --source=https://aa.usno.navy.mil/faq/leap_years
```

It drops any fact that isn't word for word in the source, and stops if the video has a number with no fact behind it. It can't tell whether a sentence without numbers is true, so read the script yourself.

## 4. Make the video

Run `yt-channel make my-channel leap-years --render`, or use your own MP4. The built-in videos are animated text with a voice or an [AI avatar](../README.md#ai-avatar), for explanations, long or short. If your channel needs footage or a screen recording, make the video with another tool and continue from the next step.

## 5. Check, approve and schedule

```bash
yt-channel check my-channel leap-years
yt-channel approve my-channel leap-years
yt-channel publish my-channel leap-years
```

`publish` uploads the video as private and sets it to go public at the next free slot. It needs [your YouTube channel connected](connect-youtube-api.md).

## 6. Keep a routine

`status` tells you what each video needs, so ten minutes a day are enough:

```bash
yt-channel status my-channel
```

If you use an AI agent with scheduled tasks, such as Claude Code, it can do this for you with the skill in this repository. It prepares the next step and stops at your approval.

## 7. Learn from your own numbers

Once a week, run `yt-channel report my-channel`. It compares each video with your channel's median for its length:

- **2.0x** means twice as many views as usual. Try a related topic.
- **0.5x** means half. Change one thing next time: the topic, the title or the thumbnail.
- **Too soon** means the video is under a week old, or there are fewer than three to compare with.

With ten videos, one result can be luck. Look for something that happens two or three times.

Back to [YouTube channel automation](../README.md).

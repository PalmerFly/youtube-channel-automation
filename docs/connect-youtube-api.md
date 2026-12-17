# How to connect the YouTube API to upload videos

To upload videos to YouTube from a script, you need a Google Cloud project with the YouTube Data API v3 turned on and an OAuth client of type Desktop app. It's free. An API key isn't enough: it can read public data, but it can't upload.

## Create the client

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create a project.
2. In **APIs & Services**, enable **YouTube Data API v3**.
3. Open **Google Auth Platform** and fill in the app's name and your email.
4. Choose the **External** audience, and add the Google account that owns the channel as a test user.
5. In **Clients**, create one of type **Desktop app**.
6. Download its JSON file and save it as:

   ```
   ~/.config/youtube-channel-automation/client.json
   ```

Don't put this file in a repository or paste it into a chat.

## Connect the channel

Run:

```bash
yt-channel connect my-channel
```

Open the address it prints, choose the account, and accept. You sign in on Google's page, so the script never sees your password. The channel's ID is saved in `channel.json`, and an upload stops if you are signed in to a different channel.

## Upload the first video as private

```bash
yt-channel publish my-channel my-video --keep-private
```

Check the video in YouTube Studio. If everything is right, the next ones can use the schedule.

## Limits to know

| Limit | Value |
| --- | --- |
| Uploads through the API | 100 a day per project |
| Other requests | 10,000 units a day. A thumbnail uses 50 and a captions file 400 |
| Title | 100 characters |
| Description | 5,000 characters |
| Tags | 500 characters in total |
| Scheduling | Only for a private video that has never been public |

Source: [YouTube Data API documentation](https://developers.google.com/youtube/v3/determine_quota_cost), checked on 17 December 2026.

## Common problems

**It asks me to sign in again every week.** While the Google project's status is "Testing", Google ends the session after 7 days. Change the status to "In production" to avoid it.

**Google says the app isn't verified.** It's your own client, so you'll see that warning. Check that the name is the one you chose before you continue.

**The thumbnail fails.** YouTube asks you to verify your phone number before you can use custom thumbnails. Verify it in YouTube Studio and run `publish` again: it only sends what's missing.

**The upload stopped halfway.** The script asks YouTube how much arrived and continues from there. If it fails several times, look in YouTube Studio before trying again.

Back to [YouTube channel automation](../README.md).

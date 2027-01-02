# Motionwright user guide

Motionwright is a desktop app where you chat with an agent that makes videos, images, logos and brand kits for you. The agent is Claude, running through the Claude Code program you already have. Everything it makes is rendered and stored on your computer.

This guide covers the app as it is in this repository today. Motionwright is in **early release**: version 0.1.1 has unsigned installers for macOS and Windows, and the Library shows voices only; see [What is not built yet](#what-is-not-built-yet).

Contents: [Before you start](#before-you-start) · [First run](#first-run) · [Making something](#making-something) · [The composer](#the-composer) · [While the agent works](#while-the-agent-works) · [Project files and Go back](#project-files-and-go-back) · [Chats and tabs](#chats-and-tabs) · [Voice dictation](#voice-dictation) · [Brand kits](#brand-kits) · [Voices](#voices) · [Gallery and more](#gallery-collections-storage-and-activity) · [Memory](#memory) · [Settings](#settings) · [Your data and privacy](#your-data-and-privacy) · [Troubleshooting](#troubleshooting)

## Before you start

You need:

- **macOS** (Apple Silicon or Intel) or **Windows x64**. Linux is not supported. Windows and Apple Silicon have not been tested by the maintainers yet.
- **Claude Code**, version 2.1.339 or newer, signed in to your own Claude account. Motionwright drives your Claude Code; it never asks for or stores your password or an API key.
- About **155 MB** of disk for the required tools, more for optional ones (see [First run](#first-run)), plus room for your renders.
- An internet connection for the first downloads and for Claude.

**Install** the app with the download button on the [website](https://hassanprodeveloper.github.io/Motionwright/), which picks the right file for your computer, or from the [releases page](https://github.com/hassanprodeveloper/Motionwright/releases/latest): a `.dmg` for Apple Silicon or Intel Macs, or `setup.exe` for Windows. The builds are not signed yet:

- **macOS:** drag Motionwright to Applications and open it. When macOS says it cannot verify the app, choose **Done** (not **Move to Bin**), open **System Settings → Privacy & Security**, scroll to **Security**, click **Open Anyway** next to Motionwright and confirm. Right-click → Open no longer works on macOS 15 and later. If you prefer Terminal, or macOS says the app is "damaged", run `xattr -dr com.apple.quarantine /Applications/Motionwright.app` and open it again.
- **Windows:** if SmartScreen warns you, choose **More info**, then **Run anyway**.

Or run it from source, which needs Node.js 22 or newer and pnpm:

```bash
pnpm install
pnpm dev
```

## First run

1. **Welcome.** The app checks Claude Code. If it says "Claude Code is not installed", "Update Claude Code" or "Sign in to Claude", press the button shown (Install, Update, Sign in). Sign-in happens on Anthropic's page; the app never sees your password. If a button cannot do it, copy the command shown under "Or paste this into a terminal", run it, then press **Re-check**. When Claude is ready, press **Continue**.
2. **Setup page.** Press **Install required tools**. Each tool row shows what it is for, its size, version and licence.

| Tool                    | Needed?  | About            | What it does                                                            |
| ----------------------- | -------- | ---------------- | ----------------------------------------------------------------------- |
| Browser engine          | required | 105 to 130 MB    | Draws each frame of your video                                          |
| ffmpeg, ffprobe         | required | 20 to 30 MB each | Encode and check video and audio                                        |
| Hyperframes             | required | included         | Turns compositions into video, images and PDFs                          |
| Speech runtime          | optional | 108 MB           | Finds word timings for captions                                         |
| Whisper small (English) | optional | 486 MB           | The captions model                                                      |
| Voice pack              | optional | 18 MB            | 70 sample voices to listen to and use                                   |
| Voice engine            | optional | 3.5 GB           | Speaks voiceovers, in sample voices or your own. Slow on older machines |

The Setup page also shows your machine (system, memory, free disk). You can come back any time from **Setup** in the sidebar, or from the "tools need setup" button in the bottom bar.

## Making something

On the home screen, under **What do you want to make?**, type what you want and press Enter. Or press **Blank chat** to start empty.

The agent can make:

- **Videos**: YouTube video (1920×1080), YouTube Short, Instagram Reel and story, TikTok, landscape video ad, square video. It renders a quick draft first, then a final MP4. Long videos are built in parts and joined.
- **Images and PDFs**: YouTube thumbnail, square, landscape and vertical ads, Instagram post, story and carousel, LinkedIn post and LinkedIn document (PDF), posters. Exported as PNG, JPG or PDF.
- **Logos**: two to six SVG concepts, then refinements, exported as SVG and PNG.
- **Audio**: voiceover in a sample voice or your own voice, captions, and background music (calm, upbeat or dramatic).
- **Brand kits**: colours, fonts, logo and tone. See [Brand kits](#brand-kits).

Tips that help:

- Say where it is going ("a 30-second Reel for a coffee shop") and the agent picks the right size and length.
- Mention a brand kit or an element with **@** so the agent uses it.
- Turn **Web research** on when the agent should look things up.
- The agent may ask questions or show a plan before it builds. Answer them; it is faster than fixing the result later.

## The composer

The box at the bottom of a chat.

- **Enter** sends. If the agent is busy, your message is **queued** and sent when it finishes. Queued messages show above the box with **Remove**.
- **+ (Attach images)** adds pictures for the agent to use.
- **Add voiceover** (waveform icon) picks an audio file from your computer (mp3, wav, m4a, ogg or flac, up to 15 minutes) and mentions it in your message. You can also drop the file on the box. See [Use your own voiceover](#use-your-own-voiceover).
- **@ Element** picks something from your library to mention. Typing `@` does the same.
- **Web research** lets the agent search the web for this work. It is the same switch as in Settings.
- **Mic** starts voice dictation. See [Voice dictation](#voice-dictation).
- While the agent works you also get **Stop** (end its turn) and **Send now** (interrupt it with your new message).

## Is my video good to go?

The app checks every final video by itself and puts the result on its card:

- **Passed**: nothing broken was found. It does not say the video is good; that is for you to judge.
- **Needs a look**: something may be wrong, or a check could not run.
- **Not passed**: something is broken, for example a missing font, cut-off text or a blank part. The agent fixes it and renders once more.
- **Not checked**: drafts and older videos.
- **Not reviewed** or **Waiting for review**: see below.

After the check, a second agent that did not make the video looks at it and names what must be fixed. The agent then makes one new version. This uses about 15,000 to 40,000 tokens of your Claude plan per review; the list shows how many. If you do not want it, say so in the chat ("skip the review for this video"). When your usage limit is reached, the review runs by itself after the limit resets, while the app is open. The second agent sees still pictures: it cannot judge movement or sound, and it can be wrong. You have the last word.

Open the video and then **Quality** to read the reasons. Press a time to jump to that moment. You can always play and export a video, also when it did not pass. If you see a problem the app missed, say so in the chat: it is written down so that it is not missed again.

The app also sets the loudness of a final video to a normal level. The picture is not changed.

## While the agent works

What you see in the chat:

- **Thinking…** and the tools it is using, one line each.
- **Questions**: a sheet above the composer with one to four questions. Pick an option (or press the number keys 1 to 9), type your own answer, or **Skip**. One option may be marked **Recommended**.
- **Plans**: press **Approve**, or **Request changes** and say what should change.
- **Confirm cards** for anything that changes your settings or downloads something: **Do it** or **Cancel**.
- **Option cards** for colour palettes (**Use this palette**) and fonts (**Heading**, **Body** or **Both**).
- **Artifact cards** for each thing it made. Open one to see the preview with its version list, **Copy file path** and **Close**. Every edit makes a new version.
- **Changed N files** after a turn that changed the project's files: open it to see the list. See [Project files and Go back](#project-files-and-go-back).
- **Errors** with **Retry**.

A chat's status shows in the sidebar: Working, Needs you, Done, Failed, Idle or Paused. **Needs you** means the agent is waiting for an answer.

At the top of a chat:

- **Pause** holds this chat's work; **Continue** resumes it.
- **Open project folder** shows this chat's files in Finder or Explorer.
- **Don't use memory in this chat** keeps this chat out of the agent's memory.

**Queue** in the bottom bar opens the job queue: renders, exports and voiceovers waiting or running, with Cancel, Pause chat, Continue and Retry. **Pause all** holds every waiting job.

If the app closes, the connection drops or you hit a Claude usage limit, the agent carries on afterwards by itself. You can turn that off in Settings (**Carry on after a break**); it uses your Claude usage without asking.

## Project files and Go back

Each chat has its own project folder. The agent keeps the work there: the files of your videos and images, and a few plain text files it reads on every turn, such as `DIRECTION.md` (the idea, audience and style) and `DECISIONS.md` (what you approved or rejected). That is how it remembers your project in a long chat or after a restart. It can read and change files in this folder only.

- **Edit by hand.** Press **Open project folder** and change any file. The agent is told which files changed on its next turn.
- **Go back.** Under **Changed N files**, press **Go back** to return every file to how it was before that turn. Everything since then is undone too: later turns, your own edits and files made by jobs. Finished videos, their versions and the chat stay. It works while nothing is running in the chat.
- **Undo** under **Put back N files** takes a "Go back" back.
- **Timed to your voice.** A video's moments are tied to the words you hear. Record the voice again and the pictures move with it.
- **Different each time.** `HISTORY.md` keeps one line per finished video; a new chat sees the last five, so your videos do not all look alike.
- **Assumed.** What the agent chose without asking is listed under "Assumed" in `DIRECTION.md`. Say so if it is wrong.
- **Scripts (Mac only).** The agent can run small scripts on your project; the chat shows **Running a script** and the command. They are locked in: they can change only this project's files, cannot read anything else of yours, and have no internet. A script stops after at most 5 minutes. On Windows the agent works without scripts.
- Files over 50 MB and links are not saved for "Go back"; it leaves them as they are.
- If the agent changes or removes an earlier decision, or lists work as finished whose file is missing, the chat says so.

## Chats and tabs

- **New chat** in the sidebar or the tab bar starts a chat. Chats are listed under **Chats** with a status dot and an Unread dot.
- Up to **8 tabs** can be open. At the limit the app asks you to close one first. Drag tabs to reorder them.
- **Rename** and **Delete** are in each chat's menu. Delete moves the chat and its outputs to the trash; you can restore them from there.

## Voice dictation

Talk instead of typing. The words land where your cursor is in the composer. Speech is turned into text **on your computer** by default; audio does not leave it.

**Set it up**

1. Open **Settings > Voice** and turn on **Dictation** (or press **Set up**). If the mic says "Voice dictation is disabled", its **Open Settings** button takes you there.
2. Pick a model under **Speech model**. If the chosen model is not downloaded yet, pressing the mic downloads it in place, with progress and **Cancel**. A small first choice is **Whisper Tiny** (46 MB). **Parakeet TDT v3** (740 MB) is very good for 25 European languages. **Parakeet Unified EN** shows English words as you speak.
3. The first time, macOS asks for microphone access. Allow it.

**Use it**

- Press the mic in the composer, or **⌘E** (macOS) / **Ctrl+E** (Windows). A pill shows the level, the time and the words as they are heard.
- Press the tick, the mic or the shortcut again to finish. **Esc** or **×** cancels. Esc never interrupts the agent.
- **Mode**: **Auto** (tap to start and stop, or hold while you talk), **Hold** (talk while holding the key) or **Toggle** (press to start, press to stop).
- Dictation stops by itself after a minute of silence (change it under **Stop after silence**).
- If you press Send while dictating, the message waits for your last words.
- If something goes wrong the recording is kept: the pill says "Couldn't transcribe. Recording kept." with **Retry**.

**Other settings**

- **Language**: auto-detect, or the language you speak. Some models detect it by themselves or only do English; the help text says so.
- **Remove filler words** drops "um" and "uh". **Vocabulary** teaches spellings, with an optional "Heard as".
- **Cloud models** (OpenAI, or any OpenAI-compatible service) need your own API key and send audio to that service. Keys are stored encrypted when your system keychain is available.
- **AI cleanup** (off by default) sends the text, never audio, to Claude Haiku or Sonnet to tidy it. Say "scratch that" to delete what you just said.
- **Advanced**: use the GPU, and how long to keep the model loaded (15 minutes by default).

## Brand kits

A brand kit holds the colours, fonts, logo and tone the agent uses to keep your work on brand.

- **Brand kits** page > **New brand kit** (or **Make a brand kit with the agent**) starts a chat: the agent asks about the name, colours, fonts, logo and tone, then builds the kit. It suggests palettes and fonts as cards; a kit in progress shows as a **Draft** and saves itself.
- Open a kit to see its palette, fonts, tone, voice, and do and don't lists. **Edit in chat** changes it; **Delete** moves it to the trash.
- Free fonts are downloaded when you pick them; fonts installed on your computer and your own font files work too.

## Voices

**Library** shows voices for voiceovers.

- Install the **voice pack** (Setup or the banner) to hear the 70 sample voices. Search by name, style or use case, and filter by Female or Male.
- **Add voice** adds your own: **Choose a file** (wav, mp3 or m4a, 5 to 30 seconds; a clean 10 to 20 second clip of one person works best) or **Record your voice**. Give it a name and confirm you have the right to use it.
- Speaking in any voice needs the **voice engine** (and the voice pack). Every voice the app makes carries an inaudible watermark.

### Use your own voiceover

Press **Add voiceover** in the composer (or drop an audio file on it), then say what you want, for example "make a 30 second launch video to this narration". The agent plays your recording as it is, builds the scenes to its timing and can add captions. The file is also saved in **Library > Voices**, so you can mention it again later.

- One voiceover per message. The agent cannot change what your recording says.
- If the speech-to-text module is not installed, the agent may ask what the recording says, to time the scenes and captions.

## Gallery, Collections, Storage and Activity

- **Gallery** lists everything your chats made, newest first. Search by title or chat, filter by kind, collection or chat, then open an output to see its versions, **Export** it, rename it, **Make current** an earlier version, or delete it. **Undo** brings a deleted output back.
- **Collections** groups outputs (a channel, a campaign). **New collection**, rename or delete one; opening it shows its outputs in the Gallery.
- **Storage** shows what uses disk space and the trash (**Restore**, **Delete now**, **Empty trash**), and **Export all data**.
- **Activity** is a log of what the agent and the job queue did, newest first, for all chats or one.

## Memory

The agent can remember things about you ("remember that my channel is about coffee"). The **Memory** page lists what it remembers, grouped by kind, with search, **Edit**, **Delete** and **Delete all**. Memory stays on your computer and is sent only to the agent in your chats.

In **Settings > General** set Memory to On, Read only or Off. Per chat, use **Don't use memory in this chat**.

## Settings

Open **Settings** at the bottom of the sidebar.

| Panel            | What is there                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------- |
| General          | Web research (on), Turns at once (1 to 8, default 3), Memory (On, Read only, Off), Carry on after a break (on) |
| Voice            | Everything in [Voice dictation](#voice-dictation)                                                              |
| Claude           | Claude Code status: Re-check, Install, Update, Sign in                                                         |
| Storage and data | Where your work lives, **Show in Finder**                                                                      |
| Tools            | Tool health and **Open Setup**                                                                                 |
| Diagnostics      | **Copy diagnostics** for bug reports                                                                           |
| About            | Version, platform, voice watermark, licences                                                                   |

## Your data and privacy

- No account, no Motionwright server, no telemetry.
- Your work is in the app's data folder (Settings > Storage and data shows it): chats, outputs, brand kits, memory, your voices and the trash under `data/`, downloaded tools under `tools/`.
- What leaves your computer:
  - Your messages and the material the agent needs go to Claude through your own Claude Code.
  - Web research sends search text through Claude and fetches public pages from your computer (respecting robots.txt).
  - For modern pages it opens a real, empty browser in the background: no accounts, no cookies, no downloads, and it is kept away from your computer and local network. It reads and looks; it does not click or type. It opens only addresses you wrote, search results, and links on those pages. Pictures of pages show in the chat and are not used in a video unless you say they may be.
  - Downloads: tools from GitHub, Google (browser engine), Python's package index and Hugging Face; fonts and the animation library from jsDelivr.
  - Only if you choose them: cloud dictation sends audio to OpenAI or the service you set; AI cleanup sends dictated text to Claude.
- **Copy diagnostics** leaves out files, titles, prompts and chats. Read it before you share it.

## Troubleshooting

- **"N tools need setup"** in the bottom bar: open Setup and press **Install required tools** or **Repair** on the tool.
- **Claude is not ready**: Settings > Claude, then follow the button (Install, Update, Sign in) and press **Re-check**.
- **The mic does nothing / "Voice dictation is disabled"**: turn on Dictation in Settings > Voice, or press **Open Settings** in the message. On macOS, check System Settings > Privacy & Security > Microphone.
- **Dictation is slow**: use a smaller model (Whisper Tiny), or turn on **Use GPU** if your machine has one.
- **A render or voiceover failed**: open **Queue** and press **Retry**, or ask the agent to try again.
- **Reporting a bug**: Settings > Diagnostics > **Copy diagnostics**, then open an issue with the bug template. Security problems go through private reporting (see `SECURITY.md`).

## What is not built yet

- **Library** shows voices only; images, logos, music and video in the library come later.

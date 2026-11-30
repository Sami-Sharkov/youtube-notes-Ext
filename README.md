# 📝 YouTube Timestamp Notes

A browser extension for Chrome and Firefox that lets you **take notes pinned to exact moments in YouTube videos**. It's useful for lectures, tutorials and courses. Click a note and the video jumps back to that moment.

![Notes panel under a YouTube video](docs/screenshot-panel.png)


![Demo](docs/demo.gif)

## Features

- **Notes under the video:** a panel below the YouTube player. Write a note and it is saved with the current time of the video.
- **Keyboard shortcut** (`Alt+N`): start a note without touching the mouse. The video pauses while you type and continues after you save.
- **Jump to a moment:** click a note's time and the video seeks there.
- **Markers on the progress bar:** a yellow mark for every note, so you can see where your notes are.
- **"Now playing" highlight:** the note for the part of the video that is playing is highlighted.
- **Edit / delete** notes (✏️ / 🗑️).
- **Library popup** (click the extension icon): all your notes from all videos, with **search**. Clicking a note opens the video at that second.
- **Badge** on the icon showing how many notes the open video has.
- **Export to Markdown**, for example to paste into your study notes.
- **Settings:** how many seconds to rewind when a note starts, pause while typing, show/hide markers.
- **Backup:** export all notes to a `.json` file and import them back. Import merges and never creates duplicates.
- Follows YouTube's **light / dark theme**.

![Popup library](docs/screenshot-popup.png)
![Settings page](docs/screenshot-options.png)

## Installation (from Release)

Download the zip for your browser from the [Releases](../../releases) page.

**Chrome / Edge / Brave**
1. Unzip `yt-timestamp-notes-1.0.0-chrome.zip`.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the unzipped folder.

**Firefox**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `yt-timestamp-notes-1.0.0-firefox.zip`.

## Building from source

Requires Node.js 18+.

```bash
npm install
npm run dev            # opens Chrome with the extension loaded, reloads on changes
npm run dev:firefox    # same for Firefox
npm run build          # production build -> .output/chrome-mv3
npm run zip            # zip for Chrome   -> .output/*-chrome.zip
npm run zip:firefox    # zip for Firefox  -> .output/*-firefox.zip (+ sources zip)
npm run compile        # TypeScript type check
```

## How it works

The project uses [WXT](https://wxt.dev). It's a build tool: every file in `entrypoints/` becomes a part of the extension, and WXT generates `manifest.json` from them plus `wxt.config.ts`. It also builds the same code for both Chrome (Manifest V3) and Firefox (Manifest V2). No UI framework is used, only TypeScript and the DOM.

```mermaid
flowchart LR
    subgraph YouTube tab
      CS[Content script<br/>panel + markers]
    end
    BG[Background<br/>shortcut + badge]
    P[Popup<br/>library + search]
    O[Options page<br/>settings + backup]
    S[(storage.local<br/>notes)]
    SY[(storage.sync<br/>settings)]

    BG -- "start-note (Alt+N)" --> CS
    CS -- "note-count" --> BG
    P -- "seek" --> CS
    CS <--> S
    P <--> S
    O <--> S
    O --> SY
    SY -. onChanged .-> CS
    S -. onChanged .-> CS
    S -. onChanged .-> P
```

| Part | File | What it does |
| --- | --- | --- |
| **Content script** | `entrypoints/youtube.content/` | Runs inside youtube.com. Adds the notes panel and the progress bar markers, reads and sets `video.currentTime`. YouTube changes videos without reloading the page, so it checks the URL twice a second and loads the notes of the new video. |
| **Background** | `entrypoints/background.ts` | Listens for the keyboard shortcut and forwards it to the YouTube tab. Shows the note count on the icon badge. |
| **Popup** | `entrypoints/popup/` | Library of all notes with search and Markdown export. When you click a note, it asks the current tab to seek. If that tab isn't playing this video, it opens a new tab at `&t=…s`. |
| **Options page** | `entrypoints/options/` | Settings, JSON backup export/import, delete everything. |
| **Shared code** | `utils/` | `notes.ts` (storage, validation, formatting), `settings.ts`, `messages.ts` (all message types), `dom.ts` (small DOM helper). |

**Storage** is the single source of truth. Notes are saved in `storage.local`, one key per video (`video:<id>`). Every part listens to `storage.onChanged`. So when you delete a note in the popup, the panel on the YouTube page updates by itself, and no extra messages are needed. Settings are saved in `storage.sync`, so they follow your browser account.

**Messages** (`utils/messages.ts`):

| Message | From → To | Why |
| --- | --- | --- |
| `start-note` | background → content | The keyboard shortcut was pressed |
| `seek` | popup → content | Jump to a time if this tab is playing that video. Replies `{ ok }`. |
| `note-count` | content → background | Update the badge number |

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Save notes and settings |
| `*://www.youtube.com/*` (content script match) | Show the panel on YouTube, and **only** on YouTube |

The extension does **not** ask for `tabs`, `downloads` or `<all_urls>`:
- Opening a new tab and sending a message to a tab don't need the `tabs` permission.
- Files are downloaded through a normal `<a download>` link, so `downloads` isn't needed.

## Handling invalid input and edge cases

- An empty note or a note over 1000 characters is rejected with a message under the input.
- Notes are inserted as **text, never as HTML**, so a note like `<script>…` can't run code (no XSS).
- The "seconds earlier" setting accepts only whole numbers from 0 to 30.
- Import checks that the file is valid JSON, that it is a backup from this extension, and that every video ID and note is valid. Broken entries are skipped and counted, and importing the same file twice adds nothing.
- If you switch videos while the notes are still loading, the old result is ignored.
- If YouTube rebuilds its page, the panel is attached again automatically.
- When the extension is reloaded or updated, the old panel is removed from open tabs.

## Project structure

```
entrypoints/
  background.ts            background script / service worker
  youtube.content/         content script (+ its CSS)
  popup/                   popup (HTML, TS, CSS)
  options/                 options page (HTML, TS, CSS)
utils/                     shared code
public/icon/               icons
wxt.config.ts              manifest settings (permissions, shortcut)
```

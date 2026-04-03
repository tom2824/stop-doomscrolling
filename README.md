# Stop Doomscrolling

A lightweight browser extension for **Microsoft Edge** and **Chrome** that automatically closes doomscrolling tabs when you exceed a time limit.

## Features

- **Session timer** — closes the tab after X continuous minutes on a site
- **Daily quota** — tracks cumulative time across the day, closes when exceeded
- **Focus Mode** — instantly blocks all configured sites with a single toggle (closes any open matching tabs immediately)
- **Pre-configured** with YouTube Shorts, TikTok, and Instagram Reels (10 min session limit)
- **Dark mode** and **FR/EN language toggle**
- "Current tab" button to auto-fill the URL pattern from your active tab
- Daily usage bar visible in the popup

## Installation

This extension is not published on any store. You can load it manually in under a minute.

### Microsoft Edge

1. Download or clone this repository
2. Open Edge and go to `edge://extensions/`
3. Enable **Developer mode** (bottom-left toggle)
4. Click **"Load unpacked"**
5. Select the `stop-doomscrolling` folder

### Google Chrome

1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable **Developer mode** (top-right toggle)
4. Click **"Load unpacked"**
5. Select the `stop-doomscrolling` folder

## Usage

Click the extension icon in your toolbar to open the popup.

| Element | Description |
|---|---|
| **Focus Mode** toggle | Blocks all configured sites immediately |
| **☽ / ☀** button | Toggle dark / light mode |
| **FR / EN** button | Switch language |
| **✏️** button | Edit an existing rule |
| **×** button | Delete a rule |
| **Current tab** button | Auto-fills the URL pattern from your active tab |

### Adding a rule

1. Enter a URL pattern (e.g. `youtube.com/shorts`) — the tab closes if the URL *contains* this text
2. Set a session limit and/or a daily quota in minutes
3. Click **+ Add rule**

The session timer resets every time you leave the tab. The daily quota accumulates all day and resets at midnight.

## How it works

- A background service worker listens to tab activation, navigation, and window focus events
- On each tab switch or navigation, it saves the elapsed time for matching URLs and starts a new session counter
- An alarm fires every 30 seconds to check the active tab against configured limits
- All settings and usage data are stored locally with `chrome.storage.local` — nothing leaves your browser

## Project structure

```
stop-doomscrolling/
├── manifest.json    # Extension config (Manifest V3)
├── background.js    # Service worker — time tracking & tab closing logic
├── popup.html       # Popup UI
└── popup.js         # Popup logic — rules, focus mode, dark mode, i18n
```

## License

MIT

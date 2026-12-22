# lock_in

A minimal Chrome/Chromium browser extension that helps you stay focused by blocking distracting websites with timed locks.

## Features

- Block any website by domain or with one click via **Block this site**
- Set a **lock duration** (hours & minutes) before a site can be unblocked
- Optional **unlock password** (stored as a SHA-256 hash in synced storage) required to remove sites after the timer expires
- Clean, built-in `blocked.html` page (no external redirect required)
- Live countdown timer and instant blocking via Chrome's `declarativeNetRequest` API
- Syncs blocked sites and lock timers across Chrome profiles via `chrome.storage.sync`

## Installation (Developer Mode)

1. Open Chrome, Edge, or Brave and go to `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this folder (`lock_in`)

## Usage

1. Click the **Lock In** extension icon in your toolbar
2. Enter a domain (e.g., `youtube.com`) and click **Block URL** (or click **Block this site** for the active tab)
3. Choose how long to lock the site
4. Optionally set an unlock password on first use
5. Once the timer ends, click the unlocked icon (🔓) to remove the site

## Project Structure

- `manifest.json` — Extension manifest (MV3)
- `background.js` — Service worker managing `declarativeNetRequest` rules
- `popup.html` / `popup.js` / `styles.css` — Extension popup UI and logic
- `blocked.html` — Page shown when visiting a blocked site

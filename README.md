<p align="center"><img src="docs/preview.svg" alt="Redgifs Downloader Button: a Download button in the top-right corner of a video" width="720"></p>

<h1 align="center">Redgifs Downloader Button</h1>

<p align="center">The button Redgifs forgot to add: save Redgifs videos as an HD MP4 with audio in one click.</p>

<p align="center">
  <a href="https://github.com/freerebirth/Redgifs-download-button/releases/latest"><img src="https://img.shields.io/github/v/release/freerebirth/Redgifs-download-button?style=flat" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/freerebirth/Redgifs-download-button?style=flat" alt="License"></a>
</p>

## Features

- One-click download of the highest quality video available, HD with audio.
- Split **Download / as** button: **as** opens Save as to choose filename and location.
- Destination folder selected in the popup: Downloads folder or a subfolder (default `Redgifs/`).
- Download history marks videos already downloaded, avoiding duplicates.
- Validated downloads: only complete MP4 videos are saved, images and XML error pages are rejected.
- Automatic retry with exponential backoff.
- Works on Chrome, Edge, Brave, Firefox and Chromium-based Android browsers; Firefox for Android support is awaiting confirmation.
- Update notifications when a new version is available.

## Installation

The extension is not on the Chrome Web Store or Firefox Add-ons (both rejected it), so it is installed manually from the [latest release](https://github.com/freerebirth/Redgifs-download-button/releases/latest).

### Chrome, Edge, Brave

1. Download `Chrome_v1.6.zip` from the [latest release](https://github.com/freerebirth/Redgifs-download-button/releases/latest).
2. Unzip it anywhere on your computer.
3. Open `chrome://extensions/`.
4. Enable **Developer mode**.
5. Click **Load unpacked** and select the unzipped folder.

### Firefox

1. Download `Firefox_v1.6.zip` from the [latest release](https://github.com/freerebirth/Redgifs-download-button/releases/latest).
2. Unzip it anywhere on your computer.
3. Open `about:debugging#/runtime/this-firefox`.
4. Click **Load Temporary Add-on** and select `manifest.json`.

A temporary add-on lasts until Firefox is restarted.

**Permanent install:** Firefox Developer Edition, Nightly, ESR or unbranded builds allow unsigned extensions. Set `xpinstall.signatures.required` to `false` in `about:config`, rename the zip to `.xpi`, then go to `about:addons` and use **Install Add-on From File**. See [Extension Signing](https://wiki.mozilla.org/Add-ons/Extension_Signing).

### Android

Chromium browsers with extension support (Kiwi, Lemur, Edge Canary): unzip `Chrome_v1.6.zip` and load it from the browser's extensions page.

Firefox for Android has no `downloads` API. The extension fetches the video in the page and saves it with a download link. If the fetch is blocked by CORS, the background fetches the video (up to 50 MB). Larger files open in a new tab. The Android download manager may ignore the configured subfolder. Firefox for Android support is awaiting confirmation from users.

## Usage

The **Download** button appears in the top-right corner of every video. **Download** saves to the configured folder; **as** opens the Save as window. The toolbar icon opens the popup to choose the destination folder.

## What's new in 1.6

- Save as: **as** opens a Save as dialog (#29).
- Destination folder option in the popup (#31).
- Validated downloads, images and XML error pages are rejected (#32).
- Fixed duplicate names and double downloads (#21).
- Firefox for Android fallback, awaiting confirmation (#26).
- Removed auto-skip feed ads.

Full history: [CHANGELOG.md](CHANGELOG.md)

## Support

If this extension is useful to you, you can support its development:

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/M4M31B5A8B)

[Liberapay](https://liberapay.com/freerebirth)

## Feedback

Bugs and suggestions: [open an issue](https://github.com/freerebirth/Redgifs-download-button/issues).

## License

Released under the terms in [LICENSE](LICENSE).

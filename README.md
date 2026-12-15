<p align="center"><img src="docs/preview.svg" alt="Redgifs Downloader Button: a Download button in the top-right corner of a video, and its Download, Saving and Downloaded states" width="760"></p>

<p align="center">The button Redgifs forgot to add: save Redgifs videos as an HD MP4 with audio in one click.</p>

<p align="center">
  <a href="https://github.com/freerebirth/Redgifs-download-button/releases/latest/download/Chrome_v1.6.zip"><img src="https://img.shields.io/badge/Download_for-Chrome-ff4fa3?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download for Chrome"></a>
  <a href="https://github.com/freerebirth/Redgifs-download-button/releases/latest/download/Firefox_v1.6.zip"><img src="https://img.shields.io/badge/Download_for-Firefox-8b5cf6?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Download for Firefox"></a>
  <a href="https://github.com/freerebirth/Redgifs-download-button/releases/latest"><img src="https://img.shields.io/github/v/release/freerebirth/Redgifs-download-button?style=for-the-badge&label=version&color=2b2233" alt="Latest version"></a>
</p>

<p align="center"><sub>Not on the Chrome Web Store or Firefox Add-ons: both stores rejected it, so it installs manually.</sub></p>

## Features

- One-click download of the highest quality video available, HD with audio.
- Split **Download / as** button: **as** opens Save as to choose filename and location.
- Destination folder selected in the popup: Downloads folder or a subfolder (default `Redgifs/`).
- Download history marks videos already downloaded, avoiding duplicates.
- Validated downloads: only complete MP4 videos are saved, images and XML error pages are rejected, with automatic retry and exponential backoff.
- Update notifications when a new version is available.
- Works on Chrome, Edge, Brave, Firefox and Chromium-based Android browsers; Firefox for Android support is awaiting confirmation.

## Installation

Every version is on the [releases page](https://github.com/freerebirth/Redgifs-download-button/releases).

### Chrome, Edge, Brave

1. Download [`Chrome_v1.6.zip`](https://github.com/freerebirth/Redgifs-download-button/releases/latest/download/Chrome_v1.6.zip).
2. Unzip it anywhere on your computer.
3. Open `chrome://extensions/`.
4. Enable **Developer mode**.
5. Click **Load unpacked** and select the unzipped folder.

### Firefox

1. Download [`Firefox_v1.6.zip`](https://github.com/freerebirth/Redgifs-download-button/releases/latest/download/Firefox_v1.6.zip).
2. Unzip it anywhere on your computer.
3. Open `about:debugging#/runtime/this-firefox`.
4. Click **Load Temporary Add-on** and select `manifest.json`.

A temporary add-on lasts until Firefox is restarted.

<details>
<summary>Permanent install (unsigned builds)</summary>

Firefox Developer Edition, Nightly, ESR or unbranded builds allow unsigned extensions. Set `xpinstall.signatures.required` to `false` in `about:config`, rename the zip to `.xpi`, then go to `about:addons` and use **Install Add-on From File**. See [Extension Signing](https://wiki.mozilla.org/Add-ons/Extension_Signing).

</details>

### Android

Chromium browsers with extension support (Kiwi, Lemur, Edge Canary): unzip `Chrome_v1.6.zip` and load it from the browser's extensions page.

<details>
<summary>Firefox for Android</summary>

Firefox for Android has no `downloads` API. The extension fetches the video in the page and saves it with a download link. If the fetch is blocked by CORS, the background fetches the video (up to 50 MB). Larger files open in a new tab. The Android download manager may ignore the configured subfolder. Firefox for Android support is awaiting confirmation from users.

</details>

## Usage

The **Download** button appears in the top-right corner of every video. **Download** saves to the configured folder; **as** opens the Save as window. The toolbar icon opens the popup to choose the destination folder.

## What's new in 1.6

- Save as: **as** opens a Save as dialog (#29).
- Destination folder option in the popup (#31).
- Validated downloads, images and XML error pages are rejected (#32).
- Fixed duplicate names and double downloads (#21).

Also: Firefox for Android fallback (#26, awaiting confirmation) and removal of auto-skip feed ads. Full history in [CHANGELOG.md](CHANGELOG.md).

## Support

If this extension is useful to you, you can support its development:

<p align="center"><a href="https://ko-fi.com/M4M31B5A8B"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>&nbsp;<a href="https://liberapay.com/freerebirth"><img src="https://liberapay.com/assets/widgets/donate.svg" alt="Donate with Liberapay" height="36"></a></p>

## Feedback

Bugs and suggestions: [open an issue](https://github.com/freerebirth/Redgifs-download-button/issues).

## License

Released under the terms in [LICENSE](LICENSE).

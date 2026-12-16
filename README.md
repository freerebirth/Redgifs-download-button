<p align="center"><img src="docs/preview.svg" alt="Redgifs video downloader: a Download button on a Redgifs video, with its Download, Saving and Downloaded states" width="760"></p>

<p align="center">Free, open-source Redgifs video downloader for Chrome, Edge, Brave and Firefox. It adds a Download button to every Redgifs video and saves it as an HD MP4 with audio in one click.</p>

<p align="center">
  <a href="https://github.com/freerebirth/Redgifs-download-button/releases/latest/download/Chrome_v1.6.zip"><img src="https://img.shields.io/badge/Download_for-Chrome-ff4fa3?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download for Chrome"></a>
  <a href="https://github.com/freerebirth/Redgifs-download-button/releases/latest/download/Firefox_v1.6.xpi"><img src="https://img.shields.io/badge/Download_for-Firefox-8b5cf6?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Download for Firefox"></a>
  <a href="https://github.com/freerebirth/Redgifs-download-button/releases/latest"><img src="https://img.shields.io/github/v/release/freerebirth/Redgifs-download-button?style=for-the-badge&label=version&color=2b2233" alt="Latest version"></a>
</p>

<p align="center"><sub>Not on the Chrome Web Store or the Firefox Add-ons store. The Firefox file is signed by Mozilla and installs in one click; Chrome installs manually.</sub></p>

<p align="center"><sub>Free, no ads, no account. If it saves you time, <a href="https://ko-fi.com/M4M31B5A8B">buy me a coffee</a>.</sub></p>

<p align="center"><sub>No extension, or on iPhone? Paste the video link on <a href="https://downloadredgifs.net">downloadredgifs.net</a>.</sub></p>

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

1. Download [`Firefox_v1.6.xpi`](https://github.com/freerebirth/Redgifs-download-button/releases/latest/download/Firefox_v1.6.xpi).
2. Click **Add** when Firefox asks to install it. If it only downloads, open `about:addons`, click the gear icon and choose **Install Add-on From File**.

The file is signed by Mozilla, so it stays installed after a restart.

<details>
<summary>Temporary install from the zip</summary>

Download [`Firefox_v1.6.zip`](https://github.com/freerebirth/Redgifs-download-button/releases/latest/download/Firefox_v1.6.zip), unzip it, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and select `manifest.json`. It lasts until Firefox is restarted.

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

## FAQ

### How do I download Redgifs videos?

Install this extension (see Installation), open any video on redgifs.com and click Download in the top-right corner of the video. The file is saved as an MP4 to your Downloads folder or to the subfolder chosen in the popup.

### Does it download in HD with sound?

Yes: it saves the highest quality available, with audio, as an MP4 file.

### Why isn't it on the Chrome Web Store or Firefox Add-ons?

Both stores rejected the public listing. The Firefox file is signed by Mozilla and installs in one click; on Chrome, Edge and Brave it is installed manually from the releases page in about a minute.

### Is it safe?

The code is open source under the MIT license, so anyone can read it. It asks only for the permissions it needs: `downloads` to save files, `storage` for settings and download history, `activeTab` and `tabs` to work on the open page, and access to `redgifs.com` plus `api.github.com` to check for updates. It has no ads, no analytics and needs no account.

### Does it work on Android?

Yes on Chromium browsers that support extensions, such as Kiwi, Lemur and Edge Canary. Firefox for Android uses a fallback download method that is still awaiting confirmation from users (see Installation).

### Can I download Redgifs videos on iPhone?

iPhone browsers cannot install this extension. Use [downloadredgifs.net](https://downloadredgifs.net) in Safari: paste the Redgifs link and download the MP4.

### Where are the files saved?

In your Downloads folder, or in a subfolder (default `Redgifs/`); you choose in the popup. The **as** button lets you pick a name and location each time.

## Support

Redgifs Downloader Button is maintained by one person in their free time. It has been downloaded more than 13,000 times, and it stays free: no ads, no account, no paywall.

Redgifs changes its site and API from time to time, and each change can break downloads. Version 1.6, for example, fixed downloads that were saving an XML error page instead of the video. Donations pay for the time to fix these breakages quickly and to test every release on Chrome and Firefox.

If the button saved you a trip to a sketchy download site, a coffee keeps it working:

<p align="center"><a href="https://ko-fi.com/M4M31B5A8B"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>&nbsp;<a href="https://liberapay.com/freerebirth"><img src="https://liberapay.com/assets/widgets/donate.svg" alt="Donate with Liberapay" height="36"></a></p>

Not in a position to donate? A star on GitHub or a mention when someone asks how to download Redgifs videos helps just as much.

## Feedback

Bugs and suggestions: [open an issue](https://github.com/freerebirth/Redgifs-download-button/issues).

## License

Released under the terms in [LICENSE](LICENSE).

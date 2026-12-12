# End-to-end browser tests

Real browsers, no mocks. Each scenario uses a fresh profile and a temporary
download directory, then runs against the live Redgifs site:

- **Chromium** (Playwright): loads the unpacked `chrome/` extension in a
  persistent context.
- **Firefox** (Selenium): builds an XPI from `firefox/`, installs it as a
  temporary add-on, and drives the Playwright Firefox build.

## Setup

```powershell
cd tests/e2e
npm install
npm run install-browsers
```

## Run

```powershell
cd tests/e2e
npm test
```

Run only one browser:

```powershell
node run.js chromium
node run.js firefox
```

## Scenarios

- Valid video: exactly one downloaded file, MP4 header `ftyp` at offset 4.
- Image: the button shows “Not a video” and no file is downloaded.
- Double click: exactly one file.
- 10 scrolls on the home feed: zero files.

The tests need network access to `redgifs.com`, `api.redgifs.com`, and
`media.redgifs.com`.

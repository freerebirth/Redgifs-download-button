# Browser tests

Loads the real extension scripts in a VM with mocked `browser`/`chrome` APIs, so
the suite needs no browser download and no network access.

```powershell
node --test "tests/browser/*.test.js"
```

- `chrome.test.js` — Chrome desktop media validation and download gate.
- `firefox.test.js` — Firefox desktop, plus the Firefox Android fallbacks:
  content fetch, `FETCH_MEDIA` background fetch, and `OPEN_MEDIA_TAB` for files
  over the 50 MB limit.

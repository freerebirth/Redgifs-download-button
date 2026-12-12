// Firefox desktop and Firefox Android download paths.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    IMAGE_ID,
    M4S_URL,
    MAX_MEDIA_BYTES,
    VIDEO_ID,
    VIDEO_URL,
    createFakeButton,
    createFirefoxHarness,
    makeBackgroundFetch,
    makeContentFetch
} = require('./helpers');

function assertMediaFetchOmitted(harness) {
    const call = harness.contentFetchCalls.find(
        (entry) => entry.url === VIDEO_URL
    );
    assert.ok(call, 'content script should fetch the media URL');
    assert.equal(call.credentials, 'omit');
}

test('Firefox desktop: valid MP4 is downloaded once', async () => {
    const harness = createFirefoxHarness();
    const button = createFakeButton(`rgdl-${VIDEO_ID}`, VIDEO_ID);

    await harness.clickDownload(button);

    assert.equal(harness.downloads.length, 1);
    assert.equal(
        harness.downloads[0].filename,
        `Redgifs/redgifs_${VIDEO_ID}.mp4`
    );
    assert.deepEqual(harness.messages, ['DOWNLOAD_DIRECT']);
    assert.equal(
        harness.contentFetchCalls.some((call) => call.url === VIDEO_URL),
        false
    );
    assert.equal(button.btn.textContent, '✅ Downloaded');
});

test('Firefox desktop: image is rejected without a download', async () => {
    const harness = createFirefoxHarness();
    const button = createFakeButton(`rgdl-${IMAGE_ID}`, IMAGE_ID);

    await harness.clickDownload(button);

    assert.equal(harness.downloads.length, 0);
    assert.deepEqual(harness.messages, []);
    assert.equal(button.btn.textContent, '❌ Not a video');
});

test('Firefox desktop: broken .m4s URL is rejected without an XML file', async () => {
    const harness = createFirefoxHarness();

    const response = await harness.sendBackground({
        type: 'DOWNLOAD_DIRECT',
        url: M4S_URL,
        filename: `redgifs_${VIDEO_ID}.mp4`,
        saveAs: false
    });

    assert.equal(response?.invalidMedia, true);
    assert.equal(harness.downloads.length, 0);
});

test('Firefox Android: no downloads API falls back to the content fetch', async () => {
    const harness = createFirefoxHarness({ hasDownloadsApi: false });
    const button = createFakeButton(`rgdl-${VIDEO_ID}`, VIDEO_ID);

    await harness.clickDownload(button);

    assert.equal(harness.downloads.length, 0);
    assert.deepEqual(harness.messages, ['DOWNLOAD_DIRECT']);
    assertMediaFetchOmitted(harness);
    assert.equal(harness.content.document.anchors.length, 1);
    assert.equal(
        harness.content.document.anchors[0].download,
        `redgifs_${VIDEO_ID}.mp4`
    );
    assert.equal(harness.content.document.anchors[0].clicked, 1);
    assert.equal(button.btn.textContent, '✅ Downloaded');
});

test('Firefox Android: CORS error falls back to FETCH_MEDIA in the background', async () => {
    const harness = createFirefoxHarness({
        hasDownloadsApi: false,
        contentFetch: makeContentFetch({ mediaFetch: 'cors-error' })
    });
    const button = createFakeButton(`rgdl-${VIDEO_ID}`, VIDEO_ID);

    await harness.clickDownload(button);

    assert.equal(harness.downloads.length, 0);
    assert.deepEqual(harness.messages, ['DOWNLOAD_DIRECT', 'FETCH_MEDIA']);
    assertMediaFetchOmitted(harness);
    assert.equal(harness.content.document.anchors.length, 1);
    assert.equal(harness.content.document.anchors[0].clicked, 1);
    assert.equal(button.btn.textContent, '✅ Downloaded');
});

test('Firefox Android: oversized file opens the media tab', async () => {
    const harness = createFirefoxHarness({
        hasDownloadsApi: false,
        contentFetch: makeContentFetch({ mediaFetch: 'cors-error' }),
        backgroundFetch: makeBackgroundFetch({
            contentLength: MAX_MEDIA_BYTES + 1
        })
    });
    const button = createFakeButton(`rgdl-${VIDEO_ID}`, VIDEO_ID);

    await harness.clickDownload(button);

    assert.equal(harness.downloads.length, 0);
    assert.deepEqual(
        harness.messages,
        ['DOWNLOAD_DIRECT', 'FETCH_MEDIA', 'OPEN_MEDIA_TAB']
    );
    assertMediaFetchOmitted(harness);
    assert.equal(harness.tabsCreated.length, 1);
    assert.equal(harness.tabsCreated[0].url, VIDEO_URL);
    assert.equal(harness.content.document.anchors.length, 0);
    assert.equal(button.btn.textContent, '↗️ Open in tab');
});

test('Firefox background: FETCH_MEDIA and OPEN_MEDIA_TAB reject untrusted input', async () => {
    const harness = createFirefoxHarness();

    const badUrl = await harness.sendBackground({
        type: 'FETCH_MEDIA',
        url: 'https://evil.example/video.mp4',
        filename: `redgifs_${VIDEO_ID}.mp4`
    });
    assert.equal(badUrl.success, false);

    const badFilename = await harness.sendBackground({
        type: 'FETCH_MEDIA',
        url: VIDEO_URL,
        filename: '../redgifs_test.mp4'
    });
    assert.equal(badFilename.success, false);

    const badTab = await harness.sendBackground({
        type: 'OPEN_MEDIA_TAB',
        url: 'https://evil.example/video.mp4'
    });
    assert.equal(badTab.success, false);
    assert.equal(harness.tabsCreated.length, 0);
});

test('Firefox background: streamed body over the limit is rejected without Content-Length', async () => {
    const harness = createFirefoxHarness();
    const response = new Response(new Uint8Array(200).fill(1));

    const result = await harness.readWithLimit(response, 100);

    assert.equal(result.tooLarge, true);
    assert.ok(result.size > 100);
});

test('Firefox Android: failed OPEN_MEDIA_TAB shows an error', async () => {
    const harness = createFirefoxHarness({
        hasDownloadsApi: false,
        contentFetch: makeContentFetch({ mediaFetch: 'cors-error' }),
        backgroundFetch: makeBackgroundFetch({
            contentLength: MAX_MEDIA_BYTES + 1
        }),
        tabsCreateError: true
    });
    const button = createFakeButton(`rgdl-${VIDEO_ID}`, VIDEO_ID);

    await harness.clickDownload(button);

    assert.deepEqual(
        harness.messages,
        ['DOWNLOAD_DIRECT', 'FETCH_MEDIA', 'OPEN_MEDIA_TAB']
    );
    assert.equal(harness.tabsCreated.length, 0);
    assert.equal(button.btn.textContent, '❌ Failed');
});

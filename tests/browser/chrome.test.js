// Chrome desktop regression checks: media validation still gates downloads.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    IMAGE_URL,
    M4S_URL,
    VIDEO_ID,
    VIDEO_URL,
    createChromeHarness
} = require('./helpers');

test('Chrome desktop: valid MP4 is downloaded once', async () => {
    const harness = createChromeHarness();

    const response = await harness.send({
        type: 'DOWNLOAD_DIRECT',
        url: VIDEO_URL,
        filename: `redgifs_${VIDEO_ID}.mp4`,
        saveAs: false
    });

    assert.equal(response?.success, true);
    assert.equal(harness.downloads.length, 1);
    assert.equal(
        harness.downloads[0].filename,
        `Redgifs/redgifs_${VIDEO_ID}.mp4`
    );
});

test('Chrome desktop: image URL is rejected without a download', async () => {
    const harness = createChromeHarness();

    const response = await harness.send({
        type: 'DOWNLOAD_DIRECT',
        url: IMAGE_URL,
        filename: `redgifs_${VIDEO_ID}.mp4`,
        saveAs: false
    });

    assert.equal(response?.invalidMedia, true);
    assert.equal(harness.downloads.length, 0);
});

test('Chrome desktop: broken .m4s URL is rejected without an XML file', async () => {
    const harness = createChromeHarness();

    const response = await harness.send({
        type: 'DOWNLOAD_DIRECT',
        url: M4S_URL,
        filename: `redgifs_${VIDEO_ID}.mp4`,
        saveAs: false
    });

    assert.equal(response?.invalidMedia, true);
    assert.equal(harness.downloads.length, 0);
});

// Real-browser E2E for the Redgifs Downloader extension.
// Chromium: Playwright persistent context with the unpacked chrome/ extension.
// Firefox: Selenium + a temporary add-on built from firefox/.
'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { chromium, firefox: playwrightFirefox } = require('playwright');
const { Builder, By } = require('selenium-webdriver');
const firefox = require('selenium-webdriver/firefox');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const CHROME_EXTENSION = path.join(REPO_ROOT, 'chrome');
const FIREFOX_EXTENSION = path.join(REPO_ROOT, 'firefox');
const VIDEO_ID = 'adorableunsightlycreature';
const IMAGE_ID = 'virtuousmenacingpika';
const WATCH_VIDEO_URL = `https://www.redgifs.com/watch/${VIDEO_ID}`;
const WATCH_IMAGE_URL = `https://www.redgifs.com/watch/${IMAGE_ID}`;
const HOME_URL = 'https://www.redgifs.com/';
const SCROLL_STEPS = 10;

// ============================================
// Utilities
// ============================================
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeTempDir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeDir(dir) {
    fs.rmSync(dir, { recursive: true, force: true });
}

function listFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    const files = [];
    const walk = (current) => {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const full = path.join(current, entry.name);
            if (entry.isDirectory()) walk(full);
            else files.push(full);
        }
    };
    walk(dir);
    return files;
}

function readHead(file, length = 12) {
    const fd = fs.openSync(file, 'r');
    try {
        const buffer = Buffer.alloc(length);
        fs.readSync(fd, buffer, 0, length, 0);
        return buffer;
    } finally {
        fs.closeSync(fd);
    }
}

function isMp4File(file) {
    return readHead(file).subarray(4, 8).toString('latin1') === 'ftyp';
}

async function waitFor(label, predicate, { timeout = 60000, interval = 250 } = {}) {
    const started = Date.now();
    let lastError = null;

    while (Date.now() - started < timeout) {
        try {
            const result = await predicate();
            if (result) return result;
        } catch (error) {
            lastError = error;
        }
        await sleep(interval);
    }

    const suffix = lastError ? ` (last error: ${lastError.message})` : '';
    throw new Error(`Timed out after ${timeout}ms waiting for ${label}${suffix}`);
}

function checkBrowserBinaries() {
    const chromiumPath = chromium.executablePath();
    if (!fs.existsSync(chromiumPath)) {
        throw new Error(`Chromium not found at ${chromiumPath}. Run "npm run install-browsers".`);
    }

    const firefoxPath = playwrightFirefox.executablePath();
    if (!fs.existsSync(firefoxPath)) {
        throw new Error(`Firefox not found at ${firefoxPath}. Run "npm run install-browsers".`);
    }

    return { chromiumPath, firefoxPath };
}

// Firefox temporary add-ons need the files at the archive root. Keep this list
// in sync with the extension contents (no nested zip).
function buildFirefoxXpi() {
    const dir = makeTempDir('redgifs-e2e-xpi-');
    const zipPath = path.join(dir, 'redgifs-test.zip');
    const xpiPath = path.join(dir, 'redgifs-test.xpi');

    execFileSync('tar', [
        '-a', '-c', '-f', zipPath,
        '-C', FIREFOX_EXTENSION,
        'manifest.json',
        'background.js',
        'content.js',
        'popup.html',
        'popup.js',
        'styles.css',
        'mp4worker.js',
        'icons'
    ], { stdio: 'pipe' });

    fs.renameSync(zipPath, xpiPath);
    return { dir, xpiPath };
}

// ============================================
// Chromium (Playwright)
// ============================================
async function launchChromium() {
    const profileDir = makeTempDir('redgifs-e2e-chromium-');
    const context = await chromium.launchPersistentContext(profileDir, {
        channel: 'chromium',
        headless: true,
        args: [
            `--disable-extensions-except=${CHROME_EXTENSION}`,
            `--load-extension=${CHROME_EXTENSION}`
        ]
    });

    let worker = context.serviceWorkers()[0];
    if (!worker) {
        worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
    }

    const page = context.pages()[0] || await context.newPage();
    return { context, page, worker, profileDir };
}

async function closeChromium(harness) {
    await harness.context.close();
    removeDir(harness.profileDir);
}

async function dismissChromiumModals(page) {
    for (const text of ['Accept All', 'Enter - I Agree']) {
        const locator = page.getByText(text, { exact: false }).first();
        if (await locator.count() > 0 && await locator.isVisible().catch(() => false)) {
            await locator.click({ timeout: 5000 }).catch(() => {});
            await sleep(800);
        }
    }
}

async function openChromiumPage(page, url) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await sleep(3000);
    await dismissChromiumModals(page);
    await sleep(1000);
}

function chromiumDownloadButton(page, videoId) {
    return page.locator(
        `#rgdl-${videoId} .redgifs-download-btn:not(.redgifs-download-as-btn)`
    ).first();
}

async function waitForChromiumButton(page, videoId) {
    const button = chromiumDownloadButton(page, videoId);
    await button.waitFor({ state: 'visible', timeout: 30000 });
    return button;
}

async function chromiumDownloads(worker) {
    return worker.evaluate(() => new Promise((resolve) => {
        chrome.downloads.search({}, resolve);
    }));
}

async function waitForChromiumDownloads(worker, expected, { timeout = 60000 } = {}) {
    return waitFor(`Chromium downloads (${expected})`, async () => {
        const items = await chromiumDownloads(worker);
        if (items.length < expected) return null;
        if (items.length > expected) return items;
        return items.every((item) =>
            item.state === 'complete' || item.state === 'interrupted'
        ) ? items : null;
    }, { timeout, interval: 500 });
}

async function assertChromiumVideo({ doubleClick = false } = {}) {
    const harness = await launchChromium();
    try {
        await openChromiumPage(harness.page, WATCH_VIDEO_URL);
        const button = await waitForChromiumButton(harness.page, VIDEO_ID);

        if (doubleClick) {
            await harness.page.evaluate((videoId) => {
                const target = document.querySelector(
                    `#rgdl-${videoId} .redgifs-download-btn:not(.redgifs-download-as-btn)`
                );
                target.click();
                target.click();
            }, VIDEO_ID);
        } else {
            await button.click();
        }

        const items = await waitForChromiumDownloads(harness.worker, 1);
        assert.equal(items.length, 1, 'expected exactly one Chromium download');
        assert.equal(items[0].state, 'complete', `download state: ${items[0].state}`);
        assert.ok(fs.existsSync(items[0].filename), `missing file: ${items[0].filename}`);
        assert.ok(isMp4File(items[0].filename), `not an MP4 (ftyp): ${items[0].filename}`);
    } finally {
        await closeChromium(harness);
    }
}

async function assertChromiumImage() {
    const harness = await launchChromium();
    try {
        await openChromiumPage(harness.page, WATCH_IMAGE_URL);
        const button = await waitForChromiumButton(harness.page, IMAGE_ID);
        await button.click();

        await waitFor('button to show Not a video', async () =>
            (await button.textContent()).includes('Not a video'),
        { timeout: 20000, interval: 100 });

        await sleep(3000);
        const items = await chromiumDownloads(harness.worker);
        assert.equal(items.length, 0, 'image must not start a download');
    } finally {
        await closeChromium(harness);
    }
}

async function assertChromiumScroll() {
    const harness = await launchChromium();
    try {
        await openChromiumPage(harness.page, HOME_URL);
        for (let i = 0; i < SCROLL_STEPS; i++) {
            await harness.page.evaluate(() => window.scrollBy(0, window.innerHeight));
            await sleep(600);
        }
        await sleep(3000);

        const items = await chromiumDownloads(harness.worker);
        assert.equal(items.length, 0, 'scrolling must not start downloads');
    } finally {
        await closeChromium(harness);
    }
}

// ============================================
// Firefox (Selenium + temporary add-on)
// ============================================
async function launchFirefox() {
    const downloadDir = makeTempDir('redgifs-e2e-firefox-downloads-');
    const { dir: xpiDir, xpiPath } = buildFirefoxXpi();
    const firefoxPath = playwrightFirefox.executablePath();

    const options = new firefox.Options()
        .setBinary(firefoxPath)
        .addArguments('-headless')
        .setPreference('browser.download.folderList', 2)
        .setPreference('browser.download.dir', downloadDir)
        .setPreference('browser.download.useDownloadDir', true)
        .setPreference('browser.download.always_ask_before_handling_new_types', false)
        .setPreference('browser.download.manager.showWhenStarting', false)
        .setPreference('browser.helperApps.neverAsk.saveToDisk', 'video/mp4,application/octet-stream');

    const driver = await new Builder()
        .forBrowser('firefox')
        .setFirefoxOptions(options)
        .build();

    try {
        await driver.installAddon(xpiPath, true);
    } catch (error) {
        await driver.quit();
        removeDir(downloadDir);
        removeDir(xpiDir);
        throw error;
    }

    return { driver, downloadDir, xpiDir };
}

async function closeFirefox(harness) {
    await harness.driver.quit();
    removeDir(harness.downloadDir);
    removeDir(harness.xpiDir);
}

async function dismissFirefoxModals(driver) {
    const clicked = await driver.executeScript(() => {
        const labels = ['Accept All', 'Accept Necessary Only', 'Enter - I Agree'];
        const result = [];
        for (const label of labels) {
            const element = [...document.querySelectorAll('button, a')].find((node) =>
                node.offsetParent !== null && node.textContent.trim().includes(label)
            );
            if (element) {
                element.click();
                result.push(label);
            }
        }
        return result;
    });

    if (clicked.length > 0) {
        await sleep(800);
    }
}

async function openFirefoxPage(driver, url) {
    await driver.get(url);
    await sleep(8000);
    await dismissFirefoxModals(driver);
    await sleep(1000);
}

function firefoxButtonSelector(videoId) {
    return `#rgdl-${videoId} .redgifs-download-btn:not(.redgifs-download-as-btn)`;
}

async function waitForFirefoxButton(driver, videoId) {
    let button = null;
    await waitFor('Firefox download button', async () => {
        const buttons = await driver.findElements(By.css(firefoxButtonSelector(videoId)));
        if (buttons.length === 0) return null;
        button = buttons[0];
        return true;
    }, { timeout: 30000, interval: 250 });
    return button;
}

async function waitForFirefoxFiles(downloadDir, expected, { timeout = 60000 } = {}) {
    let previousSizes = null;

    return waitFor(`Firefox files (${expected})`, async () => {
        // Firefox keeps a .part sidecar while/after writing; only count the
        // final files, otherwise one download looks like two.
        const files = listFiles(downloadDir).filter((file) => !file.endsWith('.part'));
        if (files.length < expected) return null;
        if (files.length > expected) return files;

        if (expected === 0) return files;

        const sizes = files.map((file) => fs.statSync(file).size);
        if (sizes.some((size) => size === 0)) return null;

        if (previousSizes && sizes.every((size, index) => size === previousSizes[index])) {
            return files;
        }

        previousSizes = sizes;
        return null;
    }, { timeout, interval: 500 });
}

async function assertFirefoxVideo({ doubleClick = false } = {}) {
    const harness = await launchFirefox();
    try {
        await openFirefoxPage(harness.driver, WATCH_VIDEO_URL);
        const button = await waitForFirefoxButton(harness.driver, VIDEO_ID);

        if (doubleClick) {
            await harness.driver.executeScript(
                'arguments[0].click(); arguments[0].click();',
                button
            );
        } else {
            await harness.driver.executeScript('arguments[0].click()', button);
        }

        const files = await waitForFirefoxFiles(harness.downloadDir, 1);
        assert.equal(files.length, 1, 'expected exactly one Firefox download');
        assert.ok(isMp4File(files[0]), `not an MP4 (ftyp): ${files[0]}`);
    } finally {
        await closeFirefox(harness);
    }
}

async function assertFirefoxImage() {
    const harness = await launchFirefox();
    try {
        await openFirefoxPage(harness.driver, WATCH_IMAGE_URL);
        const button = await waitForFirefoxButton(harness.driver, IMAGE_ID);
        await harness.driver.executeScript('arguments[0].click()', button);

        await waitFor('button to show Not a video', async () =>
            (await button.getText()).includes('Not a video'),
        { timeout: 20000, interval: 100 });

        await sleep(3000);
        const files = listFiles(harness.downloadDir);
        assert.equal(files.length, 0, 'image must not start a download');
    } finally {
        await closeFirefox(harness);
    }
}

async function assertFirefoxScroll() {
    const harness = await launchFirefox();
    try {
        await openFirefoxPage(harness.driver, HOME_URL);
        for (let i = 0; i < SCROLL_STEPS; i++) {
            await harness.driver.executeScript('window.scrollBy(0, window.innerHeight);');
            await sleep(600);
        }
        await sleep(3000);

        const files = listFiles(harness.downloadDir);
        assert.equal(files.length, 0, 'scrolling must not start downloads');
    } finally {
        await closeFirefox(harness);
    }
}

// ============================================
// Runner
// ============================================
const scenarios = [
    {
        name: 'chromium video: one file starting with ftyp',
        browser: 'chromium',
        run: () => assertChromiumVideo()
    },
    {
        name: 'chromium image: Not a video and zero files',
        browser: 'chromium',
        run: () => assertChromiumImage()
    },
    {
        name: 'chromium double click: one file',
        browser: 'chromium',
        run: () => assertChromiumVideo({ doubleClick: true })
    },
    {
        name: 'chromium 10 scrolls: zero files',
        browser: 'chromium',
        run: () => assertChromiumScroll()
    },
    {
        name: 'firefox video: one file starting with ftyp',
        browser: 'firefox',
        run: () => assertFirefoxVideo()
    },
    {
        name: 'firefox image: Not a video and zero files',
        browser: 'firefox',
        run: () => assertFirefoxImage()
    },
    {
        name: 'firefox double click: one file',
        browser: 'firefox',
        run: () => assertFirefoxVideo({ doubleClick: true })
    },
    {
        name: 'firefox 10 scrolls: zero files',
        browser: 'firefox',
        run: () => assertFirefoxScroll()
    }
];

async function main() {
    const requested = process.argv[2];
    if (requested && !['chromium', 'firefox'].includes(requested)) {
        throw new Error('Usage: node run.js [chromium|firefox]');
    }

    checkBrowserBinaries();

    const selected = requested
        ? scenarios.filter((scenario) => scenario.browser === requested)
        : scenarios;

    const failures = [];
    for (const scenario of selected) {
        const started = Date.now();
        try {
            await scenario.run();
            console.log(`PASS ${scenario.name} (${Date.now() - started}ms)`);
        } catch (error) {
            failures.push({ scenario, error });
            console.error(`FAIL ${scenario.name}`);
            console.error(error.stack || error.message);
        }
    }

    if (failures.length > 0) {
        console.error(`\n${failures.length}/${selected.length} scenarios failed`);
        process.exitCode = 1;
        return;
    }

    console.log(`\nAll ${selected.length} scenarios passed`);
}

main().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
});

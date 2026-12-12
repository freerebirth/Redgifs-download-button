// Browser-extension harness: loads the real content/background scripts in a
// VM with mocked browser APIs. No framework or network access is required.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const VIDEO_ID = 'likablechartreusecoqui';
const IMAGE_ID = 'virtuousmenacingpika';
const AUTH_URL = 'https://api.redgifs.com/v2/auth/temporary';
const VIDEO_URL = 'https://media.redgifs.com/LikableChartreusecoqui.mp4';
const IMAGE_URL = 'https://media.redgifs.com/VirtuousMenacingPika-large.jpg';
const M4S_URL = 'https://media.redgifs.com/LikableChartreusecoqui.m4s';

// Read the real limit from the background source so the tests cannot drift.
const MAX_MEDIA_BYTES = vm.runInNewContext(
    fs.readFileSync(path.join(REPO_ROOT, 'firefox', 'background.js'), 'utf8')
        .match(/const MAX_MEDIA_BYTES = ([^;]+);/)[1]
);

// 32 bytes with the MP4 signature at offset 4, like a real media response.
const MP4_BYTES = Buffer.from([
    0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70,
    0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32,
    0x61, 0x76, 0x63, 0x31, 0x6d, 0x70, 0x34, 0x31
]);

function readExtensionFile(browser, filename) {
    return fs.readFileSync(path.join(REPO_ROOT, browser, filename), 'utf8');
}

function jsonResponse(data) {
    return new Response(JSON.stringify(data), {
        status: 200,
        headers: { 'content-type': 'application/json' }
    });
}

function videoResponse({ contentLength = MP4_BYTES.length, type = 'video/mp4' } = {}) {
    return new Response(MP4_BYTES, {
        status: 200,
        headers: {
            'content-type': type,
            'content-length': String(contentLength)
        }
    });
}

function imageResponse() {
    return new Response('not a video', {
        status: 200,
        headers: { 'content-type': 'image/jpeg' }
    });
}

function xmlErrorResponse() {
    return new Response('<?xml version="1.0"?><Error><Code>AccessDenied</Code></Error>', {
        status: 403,
        headers: { 'content-type': 'application/xml' }
    });
}

function apiUrl(videoId) {
    return `https://api.redgifs.com/v2/gifs/${videoId}`;
}

// Content-script fetch mock: Redgifs API works, the media fetch can be made
// to fail with a simulated CORS error.
function makeContentFetch({ mediaFetch = 'ok' } = {}) {
    return async (url, options = {}) => {
        if (url === AUTH_URL) {
            return jsonResponse({ token: 'test-token' });
        }

        if (url === apiUrl(VIDEO_ID)) {
            return jsonResponse({
                gif: { type: 1, urls: { hd: VIDEO_URL, sd: VIDEO_URL } }
            });
        }

        if (url === apiUrl(IMAGE_ID)) {
            return jsonResponse({
                gif: { type: 2, urls: { hd: IMAGE_URL } }
            });
        }

        if (url === VIDEO_URL) {
            if (mediaFetch === 'cors-error') {
                throw new TypeError('NetworkError when attempting to fetch resource.');
            }
            // The real CDN sends ACAO without ACA-Credentials, so an include
            // request fails the CORS check even on www.redgifs.com.
            if (options.credentials === 'include') {
                throw new TypeError('CORS request with credentials was rejected.');
            }
            return videoResponse();
        }

        if (url === IMAGE_URL) {
            return imageResponse();
        }

        if (url === M4S_URL) {
            return xmlErrorResponse();
        }

        throw new Error(`Unexpected content fetch: ${url}`);
    };
}

// Background fetch mock: HEAD and GET return a valid video by default, and
// tests can override the declared Content-Length to exercise the size limit.
function makeBackgroundFetch({
    contentLength = MP4_BYTES.length,
    contentType = 'video/mp4',
    status = 200
} = {}) {
    return async (url, options = {}) => {
        if (url === VIDEO_URL) {
            if (status !== 200) {
                return xmlErrorResponse();
            }
            if (options.method === 'HEAD') {
                return new Response(null, {
                    status,
                    headers: {
                        'content-type': contentType,
                        'content-length': String(contentLength)
                    }
                });
            }
            return new Response(MP4_BYTES, {
                status,
                headers: {
                    'content-type': contentType,
                    'content-length': String(contentLength)
                }
            });
        }

        if (url === IMAGE_URL) {
            return imageResponse();
        }

        if (url === M4S_URL) {
            return xmlErrorResponse();
        }

        throw new Error(`Unexpected background fetch: ${url}`);
    };
}

function createStorage(initial = {}) {
    const data = { ...initial };
    return {
        data,
        local: {
            get: async (keys) => {
                if (typeof keys === 'string') {
                    return keys in data ? { [keys]: data[keys] } : {};
                }
                if (Array.isArray(keys)) {
                    const result = {};
                    for (const key of keys) {
                        if (key in data) result[key] = data[key];
                    }
                    return result;
                }
                return { ...data };
            },
            set: async (values) => {
                Object.assign(data, values);
            }
        }
    };
}

function createContentDocument() {
    const anchors = [];
    const body = {
        appendChild(node) {
            if (node.tagName === 'A') anchors.push(node);
        },
        removeChild() {},
        contains: () => true
    };

    return {
        readyState: 'complete',
        body,
        anchors,
        querySelectorAll: () => [],
        querySelector: () => null,
        getElementById: () => null,
        addEventListener() {},
        createElement(tagName) {
            return {
                tagName: tagName.toUpperCase(),
                style: {},
                classList: { add() {}, remove() {}, contains: () => false },
                clicked: 0,
                click() { this.clicked += 1; },
                remove() {},
                setAttribute() {},
                addEventListener() {},
                querySelector: () => null,
                querySelectorAll: () => [],
                closest: () => null
            };
        }
    };
}

function createContentSandbox(browserMock, fetchMock) {
    const objectUrls = [];
    class ContentURL extends URL {
        static createObjectURL(blob) {
            const objectUrl = `blob:mock-${objectUrls.length + 1}`;
            objectUrls.push({ objectUrl, blob });
            return objectUrl;
        }

        static revokeObjectURL() {}
    }

    const documentMock = createContentDocument();
    const sandbox = {
        console,
        fetch: fetchMock,
        URL: ContentURL,
        Blob,
        atob: (value) => Buffer.from(value, 'base64').toString('binary'),
        btoa: (value) => Buffer.from(value, 'binary').toString('base64'),
        setTimeout: () => 0,
        clearTimeout: () => {},
        setInterval: () => 0,
        clearInterval: () => {},
        browser: browserMock,
        document: documentMock,
        window: {
            location: { pathname: '/', href: 'https://www.redgifs.com/' },
            addEventListener() {}
        },
        history: { pushState() {} },
        localStorage: { getItem: () => null, setItem() {} },
        MutationObserver: class { observe() {} disconnect() {} },
        Node: { ELEMENT_NODE: 1 },
        CSS: { escape: (value) => value }
    };

    return {
        context: vm.createContext(sandbox),
        document: documentMock,
        objectUrls
    };
}

function createBackgroundSandbox(browserMock, fetchMock) {
    const sandbox = {
        console,
        fetch: fetchMock,
        URL,
        Blob,
        atob: (value) => Buffer.from(value, 'base64').toString('binary'),
        btoa: (value) => Buffer.from(value, 'binary').toString('base64'),
        setTimeout: () => 0,
        clearTimeout: () => {},
        setInterval: () => 0,
        clearInterval: () => {},
        browser: browserMock
    };
    return vm.createContext(sandbox);
}

function createFakeButton(containerId, videoId) {
    const classList = {
        states: new Set(),
        add(...names) { names.forEach((name) => this.states.add(name)); },
        remove(...names) { names.forEach((name) => this.states.delete(name)); },
        contains(name) { return this.states.has(name); }
    };

    const btn = {
        textContent: '⬇️ Download',
        style: {},
        disabled: false,
        classList,
        closest(selector) {
            if (selector === '.redgifs-download-btn-wrapper') return wrapper;
            if (selector === '.redgifs-download-btn') return btn;
            return null;
        }
    };

    const wrapper = {
        dataset: { containerId },
        querySelector: () => btn,
        querySelectorAll: () => [btn]
    };

    const container = { dataset: { feedItemId: videoId } };

    return { btn, wrapper, container };
}

function createFirefoxHarness({
    hasDownloadsApi = true,
    contentFetch = makeContentFetch(),
    backgroundFetch = makeBackgroundFetch(),
    tabsCreateError = false,
    storageData = {}
} = {}) {
    const downloads = [];
    const tabsCreated = [];
    const messages = [];
    const storage = createStorage(storageData);
    const listeners = {};

    const backgroundBrowser = {
        runtime: {
            onMessage: {
                addListener(listener) { listeners.background = listener; }
            }
        },
        storage,
        tabs: {
            create: async (options) => {
                if (tabsCreateError) {
                    throw new Error('Could not create tab');
                }
                tabsCreated.push(options);
                return { id: tabsCreated.length };
            },
            sendMessage: async () => {}
        }
    };

    if (hasDownloadsApi) {
        backgroundBrowser.downloads = {
            download: async (options) => {
                downloads.push(options);
                return downloads.length;
            }
        };
    }

    const contentBrowser = {
        runtime: {
            onMessage: {
                addListener(listener) { listeners.content = listener; }
            },
            sendMessage: async (message) => {
                messages.push(message.type);
                return listeners.background(message, { id: 'test-tab', tab: { id: 1 } });
            }
        },
        storage
    };

    const backgroundContext = createBackgroundSandbox(backgroundBrowser, backgroundFetch);
    vm.runInContext(readExtensionFile('firefox', 'background.js'), backgroundContext, {
        filename: 'firefox/background.js'
    });

    const contentFetchCalls = [];
    const content = createContentSandbox(contentBrowser, (url, options = {}) => {
        contentFetchCalls.push({
            url,
            method: options.method || 'GET',
            credentials: options.credentials
        });
        return contentFetch(url, options);
    });
    vm.runInContext(readExtensionFile('firefox', 'content.js'), content.context, {
        filename: 'firefox/content.js'
    });

    async function clickDownload(fakeButton) {
        content.context.__fakeBtn = fakeButton.btn;
        content.context.document.getElementById = () => fakeButton.container;
        await vm.runInContext('handleDownload({ target: __fakeBtn })', content.context);
    }

    function sendBackground(message) {
        return listeners.background(message, { id: 'test-tab', tab: { id: 1 } });
    }

    function readWithLimit(response, limit) {
        backgroundContext.__testResponse = response;
        return vm.runInContext(
            `readResponseWithLimit(__testResponse, ${Number(limit)})`,
            backgroundContext
        );
    }

    return {
        content,
        listeners,
        downloads,
        tabsCreated,
        messages,
        storage,
        contentFetchCalls,
        clickDownload,
        readWithLimit,
        sendBackground
    };
}

function createChromeHarness({
    backgroundFetch = makeBackgroundFetch(),
    storageData = {}
} = {}) {
    const downloads = [];
    const storage = createStorage(storageData);
    let listener = null;

    const chromeMock = {
        runtime: {
            onMessage: {
                addListener(fn) { listener = fn; }
            },
            lastError: null
        },
        storage: {
            local: {
                get(keys, callback) {
                    storage.local.get(keys).then(callback);
                },
                set(values, callback) {
                    storage.local.set(values).then(() => callback?.());
                }
            }
        },
        downloads: {
            download(options, callback) {
                downloads.push(options);
                callback(downloads.length);
            }
        },
        tabs: { sendMessage() {} }
    };

    const sandbox = {
        console,
        fetch: backgroundFetch,
        URL,
        Blob,
        atob: (value) => Buffer.from(value, 'base64').toString('binary'),
        btoa: (value) => Buffer.from(value, 'binary').toString('base64'),
        setTimeout: () => 0,
        clearTimeout: () => {},
        setInterval: () => 0,
        clearInterval: () => {},
        chrome: chromeMock
    };

    const context = vm.createContext(sandbox);
    vm.runInContext(readExtensionFile('chrome', 'background.js'), context, {
        filename: 'chrome/background.js'
    });

    function send(message) {
        return new Promise((resolve) => {
            const keepAlive = listener(message, {}, resolve);
            if (keepAlive !== true) resolve(undefined);
        });
    }

    return { context, downloads, storage, send };
}

module.exports = {
    AUTH_URL,
    IMAGE_ID,
    IMAGE_URL,
    M4S_URL,
    MAX_MEDIA_BYTES,
    MP4_BYTES,
    REPO_ROOT,
    VIDEO_ID,
    VIDEO_URL,
    apiUrl,
    createChromeHarness,
    createFakeButton,
    createFirefoxHarness,
    makeBackgroundFetch,
    makeContentFetch
};

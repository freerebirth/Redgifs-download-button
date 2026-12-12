// ============================================
// Redgifs Downloader - Content Script (Firefox)
// Version 1.5 — Manifest V3
// ============================================

'use strict';

// --- Constants ---
const CURRENT_VERSION = '1.5';
const GITHUB_REPO_API = 'https://api.github.com/repos/freerebirth/Redgifs-download-button/releases/latest';
const GITHUB_REPO_URL = 'https://github.com/freerebirth/Redgifs-download-button';
const BUTTON_RESET_DELAY = 2500;
const OBSERVER_DEBOUNCE_MS = 150;
const CLEANUP_INTERVAL_MS = 5000;
const UPDATE_CHECK_DELAY_MS = 5000;
const MEDIA_HOST = 'media.redgifs.com';

// --- State ---
const processedPlayers = new WeakSet();
const downloadHistory = new Set();
// Tracks in-flight downloads by videoId — prevents duplicate downloads when
// React remounts the player element and re-injects multiple button instances.
const activeDownloads = new Set();

// ============================================
// Download History & Settings
// ============================================
function loadSettings() {
    browser.storage.local.get(['downloadHistory']).then((result) => {
        if (result.downloadHistory) {
            result.downloadHistory.forEach(id => downloadHistory.add(id));
        }
        
        // Mark any already-injected buttons
        document.querySelectorAll('.redgifs-download-btn-wrapper').forEach(wrapper => {
            const containerId = wrapper.dataset.containerId;
            if (!containerId) return;
            const container = document.getElementById(containerId);
            if (!container) return;
            const videoId = getVideoIdFromContainer(container);
            if (videoId && downloadHistory.has(videoId)) {
                const btn = wrapper.querySelector('.redgifs-download-btn');
                if (btn && !btn.classList.contains('downloading')) {
                    setButtonState(btn, 'downloaded', '✅ Downloaded');
                }
            }
        });
    });
}

function recordDownload(videoId) {
    if (!videoId) return;
    downloadHistory.add(videoId);
    browser.storage.local.get('downloadHistory').then((result) => {
        const history = result.downloadHistory || [];
        if (!history.includes(videoId)) {
            history.push(videoId);
            browser.storage.local.set({ downloadHistory: history });
        }
    });
}

// ============================================
// Retry Manager - Exponential backoff + jitter
// ============================================
class RetryManager {
    constructor(maxRetries = 3, baseDelay = 1000) {
        this.maxRetries = maxRetries;
        this.baseDelay = baseDelay;
    }

    async execute(operation) {
        let lastError;
        for (let attempt = 0; attempt < this.maxRetries; attempt++) {
            try {
                return await operation();
            } catch (error) {
                lastError = error;
                if (attempt < this.maxRetries - 1) {
                    const jitter = Math.random() * 0.25 + 0.75;
                    const delay = this.baseDelay * Math.pow(2, attempt) * jitter;
                    await new Promise(resolve => setTimeout(resolve, delay));
                }
            }
        }
        throw new Error(`Failed after ${this.maxRetries} attempts: ${lastError.message}`);
    }
}

const retryManager = new RetryManager();

// ============================================
// Button State Management
// ============================================
function setButtonState(btn, state, text) {
    btn.classList.remove('downloading', 'success', 'error', 'downloaded');
    if (state) {
        btn.classList.add(state);
    }
    btn.textContent = text;
    // Both halves share progress and cannot start competing downloads.
    const wrapper = btn.closest('.redgifs-download-btn-wrapper');
    wrapper?.querySelectorAll('.redgifs-download-btn').forEach(button => {
        button.disabled = state === 'downloading' || state === 'success';
    });
}

function resetButton(btn) {
    setTimeout(() => {
        setButtonState(btn, null, '⬇️ Download');
        btn.style.pointerEvents = 'auto';
    }, BUTTON_RESET_DELAY);
}

// ============================================
// Update Checker
// ============================================
async function checkForUpdates() {
    try {
        const response = await fetch(GITHUB_REPO_API);
        if (!response.ok) return;

        const release = await response.json();
        const latestVersion = release.tag_name.replace('v', '');

        if (compareVersions(latestVersion, CURRENT_VERSION) > 0) {
            showUpdateNotification(latestVersion, release.html_url);
        }
    } catch (error) {
        console.warn('[RedgifsDownloader] Update check failed:', error.message);
    }
}

function compareVersions(v1, v2) {
    const parts1 = v1.split('.').map(Number);
    const parts2 = v2.split('.').map(Number);
    const len = Math.max(parts1.length, parts2.length);

    for (let i = 0; i < len; i++) {
        const num1 = parts1[i] || 0;
        const num2 = parts2[i] || 0;
        if (num1 !== num2) return num1 > num2 ? 1 : -1;
    }
    return 0;
}

function showUpdateNotification(newVersion, updateUrl) {
    const dismissedVersion = localStorage.getItem('redgifs-dismissed-version');
    if (dismissedVersion === newVersion) return;

    // Prevent duplicate notifications
    if (document.querySelector('.redgifs-update-notification')) return;

    const notification = document.createElement('div');
    notification.className = 'redgifs-update-notification';
    notification.innerHTML = `
        <div class="redgifs-update-content">
            <div>
                <strong>🔄 Update Available</strong>
                <p>Version ${newVersion} of RedGifs Downloader is available.</p>
            </div>
            <a href="${updateUrl}" target="_blank" rel="noopener">Download Update</a>
            <div class="redgifs-update-buttons">
                <button class="redgifs-update-button remind">Remind Later</button>
                <button class="redgifs-update-button dismiss">Dismiss</button>
            </div>
        </div>
    `;

    document.body.appendChild(notification);

    notification.querySelector('.remind').addEventListener('click', () => {
        notification.remove();
    });

    notification.querySelector('.dismiss').addEventListener('click', () => {
        localStorage.setItem('redgifs-dismissed-version', newVersion);
        notification.remove();
    });
}

// ============================================
// Video ID Extraction
// ============================================
function sanitizeVideoId(id) {
    if (!id) return id;
    return id
        .replace(/\.(mp4|m4s|webm|webp|jpg|jpeg|png|gif)$/i, '')
        .replace(/-(silent|mobile|large|small|poster)$/i, '')
        .replace(/[^A-Za-z0-9_-]/g, '');
}

function getVideoIdFromContainer(container) {
    // 0. data-feed-item-id — present on every video card across all page types
    //    Walk up first, then walk into children.
    const feedItemEl = container.closest('[data-feed-item-id]') ||
                       container.querySelector('[data-feed-item-id]');
    if (feedItemEl) {
        const id = feedItemEl.getAttribute('data-feed-item-id');
        if (id) return sanitizeVideoId(id);
    }
    if (container.dataset && container.dataset.feedItemId) {
        return sanitizeVideoId(container.dataset.feedItemId);
    }

    // Walk up to GifPreviewV2 if we're inside a player (legacy)
    if (container.classList && !container.classList.contains('GifPreviewV2')) {
        const gifPreview = container.closest('.GifPreviewV2');
        if (gifPreview) container = gifPreview;
    }

    // 1. Container ID (legacy gif_ prefix)
    if (container.id && container.id.startsWith('gif_')) {
        return sanitizeVideoId(container.id.replace('gif_', ''));
    }

    // 2. Video poster URL
    const video = container.querySelector('video');
    if (video?.poster) {
        const posterMatch = video.poster.match(/\/([^/]+)-mobile\.jpg$/);
        if (posterMatch?.[1]) return sanitizeVideoId(posterMatch[1]);
    }

    // 3. Page URL for /watch/ pages
    if (window.location.pathname.includes('/watch/')) {
        const urlMatch = window.location.pathname.match(/\/watch\/([^/]+)/);
        if (urlMatch?.[1]) return sanitizeVideoId(urlMatch[1]);
    }

    // 4. Meta tags
    const metaTags = document.querySelectorAll('meta[property="og:url"], meta[property="og:video"]');
    for (const meta of metaTags) {
        const content = meta.getAttribute('content');
        if (content) {
            const metaMatch = content.match(/\/([^/]+)(?:\/hd|$)/);
            if (metaMatch?.[1]) return sanitizeVideoId(metaMatch[1]);
        }
    }

    // 5. Data attributes (legacy)
    const dataElements = container.querySelectorAll('[data-id], [data-gif-id]');
    for (const el of dataElements) {
        const dataId = el.getAttribute('data-id') || el.getAttribute('data-gif-id');
        if (dataId) return sanitizeVideoId(dataId);
    }

    // 6. Image alt text
    const images = container.querySelectorAll('img[alt]');
    for (const img of images) {
        const alt = img.getAttribute('alt');
        if (alt?.startsWith('Poster for ')) {
            const id = alt.replace('Poster for ', '');
            if (id && !id.includes(' ')) return sanitizeVideoId(id);
        }
    }

    return null;
}

// ============================================
// Media validation
// ============================================
class NotAVideoError extends Error {
    constructor(message = 'Not a video') {
        super(message);
        this.name = 'NotAVideoError';
    }
}

function isMp4Url(url) {
    if (!url) return false;
    try {
        return new URL(url).pathname.toLowerCase().endsWith('.mp4');
    } catch {
        return false;
    }
}

function isRedgifsMediaUrl(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && parsed.hostname === MEDIA_HOST;
    } catch {
        return false;
    }
}

function isVideoContentType(contentType) {
    if (!contentType) return false;
    const type = contentType.split(';')[0].trim().toLowerCase();
    return type.startsWith('video/') || type === 'application/octet-stream';
}

// ============================================
// Download Logic
// ============================================
async function handleDownload(event) {
    const actionBtn = event.target.closest('.redgifs-download-btn');
    if (!actionBtn) return;

    const saveAs = actionBtn.classList.contains('redgifs-download-as-btn');
    const wrapper = actionBtn.closest('.redgifs-download-btn-wrapper');
    const btn = wrapper?.querySelector('.redgifs-download-btn') || actionBtn;
    const containerId = wrapper?.dataset.containerId;
    const container = containerId
        ? document.getElementById(containerId)
        : btn.closest('.tileItem, .Player, .TapTracker, .GifPreviewV2');

    if (!container) return;

    // Priority order for video ID:
    // 1. data-feed-item-id from container chain (most reliable — works on gallery, feed, watch)
    // 2. /watch/ URL (ground truth for watch page SPA navigation)
    // 3. DOM-based detection (legacy fallback)
    let videoId = null;

    const feedItemId = container.dataset.feedItemId
        || container.closest('[data-feed-item-id]')?.dataset.feedItemId
        || container.querySelector('[data-feed-item-id]')?.dataset.feedItemId;
    if (feedItemId) videoId = sanitizeVideoId(feedItemId);

    if (!videoId && window.location.pathname.includes('/watch/')) {
        const urlMatch = window.location.pathname.match(/\/watch\/([^/?#]+)/);
        if (urlMatch?.[1]) videoId = sanitizeVideoId(urlMatch[1]);
    }
    if (!videoId) videoId = getVideoIdFromContainer(container);

    if (!videoId) {
        setButtonState(btn, 'error', '❌ No video ID');
        resetButton(btn);
        return;
    }

    // Deduplication guard: prevent multiple button instances (created by React
    // remounting the player) from each firing a separate download.
    if (activeDownloads.has(videoId)) return;
    activeDownloads.add(videoId);

    setButtonState(btn, 'downloading', '⏳ Fetching...');
    btn.style.pointerEvents = 'none';

    try {
        // Redgifs API v2 — direct MP4 URL. Images and broken media endpoints are
        // rejected instead of being saved as .mp4 or XML.
        const directUrl = await getDirectVideoUrl(videoId);
        if (!directUrl) {
            setButtonState(btn, 'error', '❌ No MP4 URL');
            resetButton(btn);
            return;
        }

        if (await downloadViaBackground(directUrl, videoId, btn, saveAs)) {
            recordDownload(videoId);
        }
    } catch (error) {
        if (error instanceof NotAVideoError) {
            setButtonState(btn, 'error', '❌ Not a video');
        } else {
            setButtonState(btn, 'error', '❌ Failed');
        }
        resetButton(btn);
    } finally {
        // Always release the lock so a future click on another gif works
        activeDownloads.delete(videoId);
    }
}

// ============================================
// Redgifs API v2 — Direct URL resolver
// ============================================
let cachedToken = null;
let tokenExpiry = 0;

async function getRedgifsToken() {
    // Return cached token if still valid (refresh 5 min before expiry)
    if (cachedToken && Date.now() < tokenExpiry - 300000) {
        return cachedToken;
    }

    const response = await fetch('https://api.redgifs.com/v2/auth/temporary');
    if (!response.ok) throw new Error(`Auth failed: ${response.status}`);

    const data = await response.json();
    cachedToken = data.token;
    // Tokens typically last ~24h, refresh after 23h
    tokenExpiry = Date.now() + 23 * 60 * 60 * 1000;
    return cachedToken;
}

async function getDirectVideoUrl(videoId) {
    const token = await getRedgifsToken();

    const response = await fetch(`https://api.redgifs.com/v2/gifs/${videoId}`, {
        headers: {
            'Authorization': `Bearer ${token}`
        }
    });

    if (!response.ok) throw new Error(`API failed: ${response.status}`);

    const data = await response.json();
    const gif = data?.gif;

    if (!gif?.urls) throw new Error('No URLs in response');

    // Redgifs type 1 = video, type 2 = image. Never download an image as .mp4.
    if (gif.type !== 1) throw new NotAVideoError();

    // Only accept complete MP4 files (query strings are allowed).
    const candidates = [gif.urls.hd, gif.urls.sd];
    return candidates.find(url => isMp4Url(url)) || null;
}


function downloadViaBackground(url, videoId, btn, saveAs = false) {
    return new Promise((resolve) => {
        setButtonState(btn, 'downloading', '⏳ Saving...');

        browser.runtime.sendMessage({
            type: 'DOWNLOAD_DIRECT',
            url,
            filename: `redgifs_${videoId}.mp4`,
            saveAs
        }).then(async (response) => {
            // Firefox for Android has no downloads API: try the fetch fallbacks.
            if (response?.code === 'NO_DOWNLOADS_API') {
                resolve(await downloadWithAndroidFallback(url, videoId, btn, saveAs));
                return;
            }
            // Invalid media (image/XML/error page) — never save it as .mp4.
            if (response?.invalidMedia) {
                setButtonState(btn, 'error', '❌ Not a video');
                resetButton(btn);
                resolve(false);
                return;
            }
            // A rejected download may mean the user canceled Save As.
            if (!response?.success) {
                setButtonState(btn, null, '⬇️ Download');
                btn.style.pointerEvents = 'auto';
                resolve(false);
                return;
            }
            setButtonState(btn, 'success', '✅ Downloaded');
            resetButton(btn);
            resolve(true);
        }).catch(() => {
            setButtonState(btn, 'error', '❌ Error');
            resetButton(btn);
            resolve(false);
        });
    });
}

// ============================================
// Firefox Android fallbacks
// ============================================
function createMediaBlob(base64, mimeType) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType || 'video/mp4' });
}

function triggerBlobDownload(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.parentNode?.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
}

// First fallback: fetch from the content script. In Firefox MV3 content
// scripts follow the page CORS rules, which works on www.redgifs.com but can
// fail on other subdomains or when the CDN rejects the request.
async function downloadViaContentFetch(url, videoId, btn) {
    if (!isRedgifsMediaUrl(url)) {
        throw new Error('Invalid media URL');
    }

    setButtonState(btn, 'downloading', '⏳ Fetching...');
    // The CDN returns an exact Access-Control-Allow-Origin without
    // Access-Control-Allow-Credentials, so credentials:'include' would fail
    // the CORS check even on www.redgifs.com. Media URLs need no cookies.
    const response = await fetch(url, {
        credentials: 'omit',
        mode: 'cors'
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!isVideoContentType(contentType)) {
        throw new Error(`Unexpected Content-Type: ${contentType || 'unknown'}`);
    }

    const blob = await response.blob();
    if (!blob.size) {
        throw new Error('Empty media response');
    }

    triggerBlobDownload(blob, `redgifs_${videoId}.mp4`);
    return true;
}

// Second fallback: the background has host permissions, so it can fetch the
// CDN even when the page is blocked by CORS. The body comes back as base64.
async function downloadViaBackgroundFetch(url, videoId, btn) {
    setButtonState(btn, 'downloading', '⏳ Fetching...');
    const response = await browser.runtime.sendMessage({
        type: 'FETCH_MEDIA',
        url,
        filename: `redgifs_${videoId}.mp4`
    });

    if (!response?.success || !response.base64) {
        const error = new Error(response?.error || 'Background fetch failed');
        error.code = response?.code;
        throw error;
    }

    const blob = createMediaBlob(response.base64, response.mimeType);
    triggerBlobDownload(blob, `redgifs_${videoId}.mp4`);
    return true;
}

// Last resort: open the media URL in a tab for a manual save.
async function openMediaInTab(url, btn) {
    setButtonState(btn, 'downloading', '⏳ Opening...');
    const response = await browser.runtime.sendMessage({
        type: 'OPEN_MEDIA_TAB',
        url
    });

    if (!response?.success) {
        throw new Error(response?.error || 'Could not open media tab');
    }

    setButtonState(btn, null, '↗️ Open in tab');
    resetButton(btn);
}

async function downloadWithAndroidFallback(url, videoId, btn, saveAs) {
    if (saveAs) {
        // The split button needs the downloads API to show a file picker.
        setButtonState(btn, 'error', '❌ Save as unavailable');
        resetButton(btn);
        return false;
    }

    try {
        const downloaded = await downloadViaContentFetch(url, videoId, btn);
        setButtonState(btn, 'success', '✅ Downloaded');
        resetButton(btn);
        return downloaded;
    } catch (error) {
        console.warn('[RedgifsDownloader] Content fetch fallback failed:', error.message);
    }

    try {
        const downloaded = await downloadViaBackgroundFetch(url, videoId, btn);
        setButtonState(btn, 'success', '✅ Downloaded');
        resetButton(btn);
        return downloaded;
    } catch (error) {
        console.warn('[RedgifsDownloader] Background fetch fallback failed:', error.message);
    }

    try {
        await openMediaInTab(url, btn);
    } catch (error) {
        console.warn('[RedgifsDownloader] Could not open media tab:', error.message);
        setButtonState(btn, 'error', '❌ Failed');
        resetButton(btn);
    }

    return false;
}

// ============================================
// Button Injection
// ============================================
function addDownloadButton(container) {
    if (!container) return;

    // Use data-feed-item-id as the stable dedup key (survives React remounts).
    const feedItemId = container.dataset.feedItemId
        || container.closest('[data-feed-item-id]')?.dataset.feedItemId;
    const stableKey = feedItemId || container.id;

    // Ensure the container has a DOM id so we can look it up from the wrapper.
    if (!container.id || container.id.startsWith('redgifs-container-')) {
        container.id = feedItemId
            ? 'rgdl-' + feedItemId
            : 'redgifs-container-' + Math.random().toString(36).substring(2, 9);
    }

    // Skip if already has a button inside this container
    if (container.querySelector('.redgifs-download-btn-wrapper')) return;

    // Skip if a wrapper already points at the same stable key (survives React remounts)
    if (stableKey) {
        const existingWrapper = document.querySelector(
            `.redgifs-download-btn-wrapper[data-stable-key="${CSS.escape(stableKey)}"]`
        );
        if (existingWrapper && document.body.contains(existingWrapper)) return;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'redgifs-download-btn-wrapper';
    wrapper.dataset.containerId = container.id;
    if (stableKey) wrapper.dataset.stableKey = stableKey;

    const btn = document.createElement('button');
    btn.className = 'redgifs-download-btn';
    btn.type = 'button';
    btn.textContent = '⬇️ Download';
    btn.title = 'Download to your configured folder';

    const asBtn = document.createElement('button');
    asBtn.className = 'redgifs-download-btn redgifs-download-as-btn';
    asBtn.type = 'button';
    asBtn.textContent = 'as';
    asBtn.title = 'Choose filename and save location';
    asBtn.setAttribute('aria-label', 'Download video as');

    // Check download history
    const videoId = getVideoIdFromContainer(container);
    if (videoId && downloadHistory.has(videoId)) {
        setButtonState(btn, 'downloaded', '✅ Downloaded');
    }

    [btn, asBtn].forEach(button => {
        button.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleDownload(e);
        });
        wrapper.appendChild(button);
    });
    container.appendChild(wrapper);
}

// ============================================
// DOM Observer — Detect new videos
// ============================================
function processElement(element) {
    if (!element || !element.classList) return;

    // ── New selectors (current redgifs.com DOM) ──────────────────────────────

    // Gallery grid item (.tileItem with data-feed-item-id) — user profile pages
    if (element.classList.contains('tileItem')) {
        if (!processedPlayers.has(element)) {
            processedPlayers.add(element);
            addDownloadButton(element);
        }
        return;
    }

    // Feed/watch player container (.Player) — home feed, search, watch pages
    if (element.classList.contains('Player')) {
        if (!processedPlayers.has(element)) {
            processedPlayers.add(element);
            addDownloadButton(element);
        }
        return;
    }

    // ── Legacy selectors (kept for compatibility) ────────────────────────────

    // TapTracker / PlayerV2 — older redgifs DOM
    if (element.classList.contains('TapTracker') || element.classList.contains('PlayerV2')) {
        if (!processedPlayers.has(element)) {
            processedPlayers.add(element);
            addDownloadButton(element);
        }
        return;
    }

    // GifPreviewV2 — look for inner player
    if (element.classList.contains('GifPreviewV2')) {
        const player = element.querySelector('.TapTracker, .PlayerV2, .Player');
        const target = player || element;
        if (!processedPlayers.has(target)) {
            processedPlayers.add(target);
            addDownloadButton(target);
        }
        return;
    }

    // Fallback for video elements — walk up to nearest known container
    if (element.tagName === 'VIDEO') {
        const playerContainer = element.closest(
            '.tileItem, .Player, .TapTracker, .PlayerV2, .GifPreviewV2'
        );
        if (playerContainer && !processedPlayers.has(playerContainer)) {
            processedPlayers.add(playerContainer);
            addDownloadButton(playerContainer);
        }
    }
}

function initObservers() {
    let debounceTimer = null;
    let pendingNodes = [];

    const processPendingNodes = () => {
        const nodes = pendingNodes;
        pendingNodes = [];
        debounceTimer = null;

        for (const node of nodes) {
            processElement(node);
            if (node.querySelectorAll) {
                node.querySelectorAll(
                    '.GifPreviewV2, .TapTracker, .PlayerV2, .tileItem, .Player, video'
                ).forEach(processElement);
            }
        }
    };

    const cleanupOrphanedWrappers = () => {
        document.querySelectorAll('.redgifs-download-btn-wrapper').forEach(wrapper => {
            const containerId = wrapper.dataset.containerId;
            if (!containerId) {
                wrapper.remove();
                return;
            }
            // Never remove a wrapper whose button is actively downloading —
            // the container ID may be temporarily absent during SPA transitions.
            const btn = wrapper.querySelector('.redgifs-download-btn');
            if (btn?.classList.contains('downloading')) return;

            const container = document.getElementById(containerId);
            if (!container || !document.body.contains(container)) {
                wrapper.remove();
            }
        });
    };

    const observer = new MutationObserver((mutations) => {
        let needsCleanup = false;

        for (const mutation of mutations) {
            if (mutation.type !== 'childList') continue;

            if (mutation.removedNodes.length > 0) needsCleanup = true;

            for (const node of mutation.addedNodes) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    pendingNodes.push(node);
                }
            }
        }

        if (pendingNodes.length > 0 && !debounceTimer) {
            debounceTimer = setTimeout(processPendingNodes, OBSERVER_DEBOUNCE_MS);
        }

        if (needsCleanup) cleanupOrphanedWrappers();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    // Initial scan — covers all current and legacy container types
    document.querySelectorAll(
        '.GifPreviewV2, .TapTracker, .PlayerV2, .tileItem, .Player'
    ).forEach(processElement);

    // Periodic cleanup for orphaned wrappers
    setInterval(cleanupOrphanedWrappers, CLEANUP_INTERVAL_MS);
}

// ============================================
// Message Listener — Background communication
// ============================================
browser.runtime.onMessage.addListener((message) => {
    if (message.type === 'FETCH_SEGMENT') {
        fetchSegmentAndRespond(message.segmentId, message.url, message.byteRange);
    }
});

async function fetchSegmentAndRespond(segmentId, url, byteRange) {
    try {
        const buffer = await retryManager.execute(() => {
            return new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open('GET', url, true);
                xhr.responseType = 'arraybuffer';
                xhr.timeout = 30000;

                if (byteRange) {
                    const start = byteRange.start || byteRange.offset || 0;
                    const end = start + byteRange.length - 1;
                    xhr.setRequestHeader('Range', `bytes=${start}-${end}`);
                }

                xhr.onload = () => {
                    if (xhr.status === 200 || xhr.status === 206) {
                        resolve(xhr.response);
                    } else {
                        reject(new Error(`Segment fetch failed: ${xhr.status}`));
                    }
                };
                xhr.onerror = () => reject(new Error('Network error fetching segment'));
                xhr.ontimeout = () => reject(new Error('Timeout fetching segment'));
                xhr.send();
            });
        });

        browser.runtime.sendMessage({
            type: 'SEGMENT_DATA',
            segmentId,
            data: arrayBufferToBase64(buffer)
        });
    } catch (error) {
        browser.runtime.sendMessage({
            type: 'SEGMENT_ERROR',
            segmentId,
            error: error.message
        });
    }
}

// ============================================
// Utilities
// ============================================
function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunks = [];
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
    }
    return btoa(chunks.join(''));
}

// ============================================
// Watch-page URL change handler
// Resets download button label when user navigates to next/prev gif
// ============================================
function initWatchPageNavigationWatcher() {
    if (!window.location.pathname.includes('/watch/')) return;

    const resetWatchButton = () => {
        if (!window.location.pathname.includes('/watch/')) return;
        document.querySelectorAll('.redgifs-download-btn:not(.redgifs-download-as-btn)').forEach(btn => {
            if (!btn.classList.contains('downloading')) {
                setButtonState(btn, null, '⬇️ Download');
                btn.style.pointerEvents = 'auto';
            }
        });
    };

    // Intercept history.pushState so we catch SPA navigations
    const originalPushState = history.pushState.bind(history);
    history.pushState = function (...args) {
        originalPushState(...args);
        resetWatchButton();
    };

    // popstate handles browser back/forward
    window.addEventListener('popstate', resetWatchButton);
}

// ============================================
// Initialization
// ============================================
// Load settings and download history
loadSettings();

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initObservers);
} else {
    initObservers();
}

// Watch-page: reset button on next/prev navigation
initWatchPageNavigationWatcher();

// Check for updates after a delay
setTimeout(checkForUpdates, UPDATE_CHECK_DELAY_MS);

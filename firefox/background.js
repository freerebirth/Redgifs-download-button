// ============================================
// Redgifs Downloader - Background Script (Firefox MV3)
// Version 1.5
// ============================================

'use strict';

// Default download subfolder inside Downloads
const DEFAULT_DOWNLOAD_FOLDER = "Redgifs/";

// Base64 fallback for Firefox Android: keep it bounded so the background
// message does not try to serialise a huge video into memory.
const MAX_MEDIA_BYTES = 50 * 1024 * 1024;

// Track pending segment requests
const pendingSegments = new Map();

// ============================================
// Media URL validation
// ============================================
function isVideoContentType(contentType) {
    if (!contentType) return false;
    const type = contentType.split(';')[0].trim().toLowerCase();
    return type.startsWith('video/') || type === 'application/octet-stream';
}

// Only fetch media from the Redgifs CDN, and only with the filename shape the
// content script uses. This prevents the Android fallback from becoming an
// arbitrary URL fetcher.
function isAllowedMediaUrl(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && parsed.hostname === 'media.redgifs.com';
    } catch {
        return false;
    }
}

function isSafeMediaFilename(filename) {
    return typeof filename === 'string' &&
        /^redgifs_[A-Za-z0-9_-]+\.mp4$/.test(filename);
}

// Probe media URLs before handing them to downloads.download: broken HLS
// endpoints answer 403 with an XML body, images answer image/*, and both used
// to be saved as redgifs_<id>.mp4.
async function checkMediaUrl(url) {
    let lastError = 'Media check failed';
    let sawResponse = false;

    const attempts = [
        { method: 'HEAD' },
        { method: 'GET', headers: { 'Range': 'bytes=0-0' } }
    ];

    for (const options of attempts) {
        try {
            const response = await fetch(url, {
                ...options,
                credentials: 'include',
                mode: 'cors'
            });
            sawResponse = true;

            const contentType = response.headers.get('content-type') || '';
            if (response.ok && isVideoContentType(contentType)) {
                return { ok: true };
            }

            lastError = response.ok
                ? `Unexpected Content-Type: ${contentType || 'unknown'}`
                : `HTTP ${response.status}`;
        } catch (error) {
            lastError = error.message;
        }
    }

    return { ok: false, invalidMedia: sawResponse, error: lastError };
}

// ============================================
// Message Router
// ============================================
browser.runtime.onMessage.addListener((message, sender) => {
    switch (message.type) {
        case 'DOWNLOAD_DIRECT':
            return handleDirectDownload(message.url, message.filename, message.saveAs === true);

        case 'FETCH_MEDIA':
            return handleFetchMedia(message.url, message.filename);

        case 'OPEN_MEDIA_TAB':
            return handleOpenMediaTab(message.url);

        case 'PROCESS_VIDEO':
            handleVideoProcessing(message.videoId, message.manifest, sender.tab.id, message.saveAs === true);
            break;

        case 'SEGMENT_DATA':
            handleSegmentData(message.segmentId, message.data);
            break;

        case 'SEGMENT_ERROR':
            handleSegmentError(message.segmentId, message.error);
            break;
    }
});

// ============================================
// Direct Download (primary method)
// ============================================
async function handleDirectDownload(url, filename, saveAs = false) {
    // Firefox for Android removed the downloads API in 79. Tell the content
    // script so it can use the page-level/background fetch fallbacks.
    if (!browser.downloads?.download) {
        return { success: false, code: 'NO_DOWNLOADS_API' };
    }

    const check = await checkMediaUrl(url);
    if (!check.ok) {
        const response = { success: false, error: check.error };
        if (check.invalidMedia) {
            response.invalidMedia = true;
            response.retryable = false;
        }
        return response;
    }

    const result = await browser.storage.local.get('downloadFolder');
    const folder = result.downloadFolder ?? DEFAULT_DOWNLOAD_FOLDER;
    const finalFilename = folder ? folder + filename : filename;

    try {
        const downloadId = await browser.downloads.download({
            url,
            filename: finalFilename,
            saveAs
        });
        return { success: true, downloadId };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// ============================================
// Firefox Android fallbacks
// ============================================
// Read a response while enforcing a hard size cap, so a server that omits
// Content-Length cannot make us buffer an arbitrarily large video.
async function readResponseWithLimit(response, limit = MAX_MEDIA_BYTES) {
    const reader = response.body?.getReader();
    if (!reader) {
        const buffer = await response.arrayBuffer();
        return {
            buffer,
            size: buffer.byteLength,
            tooLarge: buffer.byteLength > limit
        };
    }

    const chunks = [];
    let size = 0;

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        size += value.byteLength;
        if (size > limit) {
            await reader.cancel().catch(() => {});
            return { size, tooLarge: true };
        }
        chunks.push(value);
    }

    const merged = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }

    return { buffer: merged.buffer, size, tooLarge: false };
}

// Fetch the media in the background (host permissions bypass page CORS) and
// return it as base64 so the content script can save it with an <a download>.
async function handleFetchMedia(url, filename) {
    if (!isAllowedMediaUrl(url) || !isSafeMediaFilename(filename)) {
        return { success: false, error: 'Invalid media request' };
    }

    try {
        const response = await fetch(url, {
            credentials: 'omit',
            mode: 'cors'
        });

        if (!response.ok) {
            return { success: false, error: `HTTP ${response.status}` };
        }

        const contentType = response.headers.get('content-type') || '';
        if (!isVideoContentType(contentType)) {
            return {
                success: false,
                invalidMedia: true,
                error: `Unexpected Content-Type: ${contentType || 'unknown'}`
            };
        }

        const declaredSize = Number(response.headers.get('content-length'));
        if (Number.isFinite(declaredSize) && declaredSize > MAX_MEDIA_BYTES) {
            return {
                success: false,
                code: 'TOO_LARGE',
                size: declaredSize,
                limit: MAX_MEDIA_BYTES,
                error: 'File too large'
            };
        }

        const body = await readResponseWithLimit(response);
        if (body.tooLarge) {
            return {
                success: false,
                code: 'TOO_LARGE',
                size: body.size,
                limit: MAX_MEDIA_BYTES,
                error: 'File too large'
            };
        }

        return {
            success: true,
            base64: arrayBufferToBase64(body.buffer),
            mimeType: contentType.split(';')[0].trim(),
            size: body.size,
            filename
        };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// Last resort: open the media URL in a tab so the user can save it manually.
async function handleOpenMediaTab(url) {
    if (!isAllowedMediaUrl(url)) {
        return { success: false, error: 'Invalid media URL' };
    }

    try {
        const tab = await browser.tabs.create({ url });
        return { success: true, tabId: tab?.id };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// ============================================
// M3U8 Segment Processing (fallback method)
// ============================================
function parseM3u8(manifest) {
    const lines = manifest.split('\n');
    const segments = [];
    let initSegment = null;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();

        if (line.startsWith('#EXT-X-MAP:')) {
            const uriMatch = line.match(/URI="([^"]+)"/);
            if (uriMatch?.[1]) {
                let byteRange = null;
                const byteRangeMatch = line.match(/BYTERANGE="([^"]+)"/);
                if (byteRangeMatch?.[1]) {
                    const rangeParts = byteRangeMatch[1].split('@');
                    if (rangeParts.length === 2) {
                        byteRange = {
                            length: parseInt(rangeParts[0], 10),
                            start: parseInt(rangeParts[1], 10)
                        };
                    }
                }
                initSegment = { url: uriMatch[1], byteRange };
            }
        }

        if (line.startsWith('#EXTINF:')) {
            const durationMatch = line.match(/#EXTINF:([^,]+)/);
            const duration = durationMatch ? parseFloat(durationMatch[1]) : 0;

            if (i + 1 < lines.length) {
                const segmentUrl = lines[++i].trim();
                if (!segmentUrl.startsWith('#')) {
                    let byteRange = null;

                    // Check for byte range on preceding line
                    if (i > 1 && lines[i - 2].startsWith('#EXT-X-BYTERANGE:')) {
                        const rangeInfo = lines[i - 2].substring(17).trim();
                        const rangeParts = rangeInfo.split('@');
                        byteRange = {
                            length: parseInt(rangeParts[0], 10),
                            start: rangeParts.length === 2 ? parseInt(rangeParts[1], 10) : 0
                        };
                    }

                    segments.push({ url: segmentUrl, duration, byteRange });
                }
            }
        }
    }

    return { segments, initSegment };
}

// ============================================
// Video Processing Pipeline
// ============================================
async function handleVideoProcessing(videoId, manifest, tabId, saveAs = false) {
    try {
        const { segments, initSegment } = parseM3u8(manifest);

        if (segments.length === 0) {
            throw new Error('No segments found in manifest');
        }

        // Process init segment
        let initData = null;
        if (initSegment) {
            initData = await fetchSegmentFromContentScript(tabId, initSegment);
        }

        // Process video segments
        const videoSegments = [];
        for (let i = 0; i < segments.length; i++) {
            const segmentData = await fetchSegmentFromContentScript(tabId, segments[i]);
            videoSegments.push(segmentData);

            const progress = ((i + 1) / segments.length) * 100;
            browser.tabs.sendMessage(tabId, {
                type: 'PROGRESS_UPDATE',
                progress
            }).catch(() => {}); // Tab may have closed
        }

        // Combine segments
        const totalSize = videoSegments.reduce((t, s) => t + s.byteLength, 0)
            + (initData ? initData.byteLength : 0);

        const finalResult = new Uint8Array(totalSize);
        let offset = 0;

        if (initData) {
            finalResult.set(new Uint8Array(initData), offset);
            offset += initData.byteLength;
        }

        for (const segment of videoSegments) {
            finalResult.set(new Uint8Array(segment), offset);
            offset += segment.byteLength;
        }

        // Download
        const blob = new Blob([finalResult], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);

        const storageResult = await browser.storage.local.get('downloadFolder');
        const folder = storageResult.downloadFolder ?? DEFAULT_DOWNLOAD_FOLDER;
        const dlFilename = folder ? `${folder}redgifs_${videoId}.mp4` : `redgifs_${videoId}.mp4`;

        await browser.downloads.download({
            url,
            filename: dlFilename,
            saveAs
        });
    } catch (error) {
        browser.tabs.sendMessage(tabId, {
            type: 'DOWNLOAD_ERROR',
            error: error.message
        }).catch(() => {});
    }
}

// ============================================
// Segment Communication
// ============================================
function fetchSegmentFromContentScript(tabId, segment) {
    return new Promise((resolve, reject) => {
        const segmentId = Math.random().toString(36).substring(2, 9);
        pendingSegments.set(segmentId, { resolve, reject });

        browser.tabs.sendMessage(tabId, {
            type: 'FETCH_SEGMENT',
            segmentId,
            url: segment.url,
            byteRange: segment.byteRange
        }).catch(() => {
            pendingSegments.delete(segmentId);
            reject(new Error('Failed to reach content script'));
        });
    });
}

function handleSegmentData(segmentId, base64Data) {
    const pending = pendingSegments.get(segmentId);
    if (pending) {
        pendingSegments.delete(segmentId);
        pending.resolve(base64ToArrayBuffer(base64Data));
    }
}

function handleSegmentError(segmentId, error) {
    const pending = pendingSegments.get(segmentId);
    if (pending) {
        pendingSegments.delete(segmentId);
        pending.reject(new Error(error));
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

function base64ToArrayBuffer(base64) {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
}
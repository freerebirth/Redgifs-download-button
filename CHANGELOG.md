# Changelog

All notable changes to this project are documented in this file.

## [1.6] - 2026-12-12

### Added

- Save as: each video has a split Download / as button; **as** opens Save as to choose filename and location (#29).
- Download folder option in the popup: Downloads folder or a custom subfolder, default `Redgifs/`; the popup shows the correct version (#31).
- Firefox for Android fallback: when the downloads API is unavailable, the video is fetched and saved through a link, or opened in a new tab as a last resort (awaiting confirmation from Android users) (#26).

### Fixed

- Validated media: images and XML error pages are no longer saved as `.mp4`; broken HLS/`.m4s` fallbacks were removed and downloads are checked for a video Content-Type (#32).
- Duplicate names and double downloads fixed: navigating next/prev on the watch page gives each video its own filename, and a single click saves a single file (#21).

### Changed

- Firefox build is signed by Mozilla and installs permanently from `Firefox_v1.6.xpi`; the add-on ID changed to `redgifs-downloader@freerebirth` and the manifest declares no data collection.

### Removed

- Auto-skip feed ads: video ads are now embedded in the feed, so the feature no longer worked; its popup toggle was removed.

## [1.5] - 2026-03-16

### Added

- Download history: buttons show "Downloaded" for previously downloaded videos and persist across sessions.
- Organized downloads: all videos save to a `Redgifs/` subfolder inside Downloads.

### Fixed

- Downloads no longer fail for videos with `-silent` or `-mobile` URL suffixes.
- Fallback downloads now save to the configured folder.
- Improved video ID extraction with sanitization of file extensions.

## [1.4]

### Added

- Android browser support (Kiwi, Lemur).
- 3-tier download fallback system.
- Automatic retry with exponential backoff and jitter.
- Firefox Manifest V3 migration.

### Fixed

- Fixed a crash on Chrome that broke downloads on certain pages.
- Fixed update notifications on Firefox.
- Fixed the `.m4s` file extension issue; downloads now always save as `.mp4`.

### Changed

- Reduced code size by 45% by removing dead code and duplication.

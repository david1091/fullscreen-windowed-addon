# Fullscreen Windowed

A browser extension that shows images, GIFs and videos **full screen inside the browser window**, instead of taking over the whole monitor like native fullscreen.

## Status

| Browser | Folder | Version | State |
|---|---|---|---|
| Firefox | [`firefox/`](firefox/) | 1.0.0 | Images, GIFs, videos (including embedded/iframe players), video timeline, skip and volume, custom keys, ignored pages |
| Chrome | [`chrome/`](chrome/) | 1.0.0 | Same features as Firefox 1.0.0 (Chrome 120+, also Edge, Brave, Opera) |

See [`firefox/README.md`](firefox/README.md) for features, installation, keyboard shortcuts, technical notes and the changelog, and [`chrome/README.md`](chrome/README.md) for what differs in Chrome.

## Quick start (Firefox)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `firefox/manifest.json`.

## Quick start (Chrome)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `chrome/` folder.

## Repository layout

```
firefox/     Firefox extension (Manifest V3)
chrome/      Chrome extension (Manifest V3, service worker)
tests/       Manual / automated test pages (see tests/README.md)
store/amo/   addons.mozilla.org listing text, reviewer notes and screenshots
scripts/     package-firefox.sh / package-chrome.sh: build dist/fullscreen-windowed-<browser>-<version>.zip
.github/     release workflows and release-notes templates
```

## GitHub releases

[`.github/workflows/release-firefox.yml`](.github/workflows/release-firefox.yml) publishes a release for the `version` in `firefox/manifest.json`, with the zip built by `scripts/package-firefox.sh` attached and notes from [`.github/release-notes-template.md`](.github/release-notes-template.md) plus that version's changelog entry in `firefox/README.md`. It runs when:

- a change to `firefox/manifest.json` reaches `main` (a version bump is merged): it creates the tag `vX.Y.Z` and the release, unless that release already exists;
- it is started by hand from the **Actions** tab (**Run workflow**);
- a tag `vX.Y.Z` is pushed (it must match the manifest version):

```sh
git tag v1.0.0 && git push origin v1.0.0
```

[`.github/workflows/release-chrome.yml`](.github/workflows/release-chrome.yml) does the same for `chrome/manifest.json`, with tags `chrome-vX.Y.Z`, the zip from `scripts/package-chrome.sh`, notes from [`.github/release-notes-template-chrome.md`](.github/release-notes-template-chrome.md) and the changelog in `chrome/README.md`. Merging a version bump of both manifests to `main` publishes both releases (`vX.Y.Z` and `chrome-vX.Y.Z`).

## Publishing on addons.mozilla.org

1. Commit, then run `scripts/package-firefox.sh` to build the zip from the committed `firefox/` folder.
2. Upload it at https://addons.mozilla.org/developers/ ("Submit a New Add-on" → "On this site").
3. Fill in the listing from [`store/amo/listing.md`](store/amo/listing.md), add the screenshots and paste [`store/amo/reviewer-notes.md`](store/amo/reviewer-notes.md) into "Notes to Reviewer".
4. Every new upload needs a higher `version` in `firefox/manifest.json`.

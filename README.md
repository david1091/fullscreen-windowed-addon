# Fullscreen Windowed

A browser extension that shows images, GIFs and videos **full screen inside the browser window**, instead of taking over the whole monitor like native fullscreen.

## Status

| Browser | Folder | Version | State |
|---|---|---|---|
| Firefox | [`firefox/`](firefox/) | 0.7.2 | Images, GIFs, videos (including embedded/iframe players), video timeline, skip and volume, custom keys, ignored pages |
| Chrome | — | — | Planned (the code already uses `browser ?? chrome`) |

See [`firefox/README.md`](firefox/README.md) for features, installation, keyboard shortcuts, technical notes and the changelog.

## Quick start (Firefox)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `firefox/manifest.json`.

## Repository layout

```
firefox/     Firefox extension (Manifest V3)
tests/       Manual / automated test pages (see tests/README.md)
store/amo/   addons.mozilla.org listing text, reviewer notes and screenshots
scripts/     package-firefox.sh: builds dist/fullscreen-windowed-firefox-<version>.zip
.github/     release workflow and release-notes template
```

## GitHub releases

Pushing a tag `vX.Y.Z` runs [`.github/workflows/release-firefox.yml`](.github/workflows/release-firefox.yml): it checks that the tag matches `version` in `firefox/manifest.json`, builds the zip with `scripts/package-firefox.sh` and publishes a release with it attached. The notes come from [`.github/release-notes-template.md`](.github/release-notes-template.md) plus that version's changelog entry in `firefox/README.md`.

```sh
git tag v0.7.2 && git push origin v0.7.2
```

## Publishing on addons.mozilla.org

1. Commit, then run `scripts/package-firefox.sh` to build the zip from the committed `firefox/` folder.
2. Upload it at https://addons.mozilla.org/developers/ ("Submit a New Add-on" → "On this site").
3. Fill in the listing from [`store/amo/listing.md`](store/amo/listing.md), add the screenshots and paste [`store/amo/reviewer-notes.md`](store/amo/reviewer-notes.md) into "Notes to Reviewer".
4. Every new upload needs a higher `version` in `firefox/manifest.json`.

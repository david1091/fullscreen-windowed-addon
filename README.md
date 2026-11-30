# Fullscreen Windowed

A browser extension that shows images, GIFs and videos **full screen inside the browser window**, instead of taking over the whole monitor like native fullscreen.

## Status

| Browser | Folder | Version | State |
|---|---|---|---|
| Firefox | [`firefox/`](firefox/) | 0.6.1 | Images, GIFs, videos (including embedded/iframe players), video timeline, skip and volume, custom keys, ignored pages |
| Chrome | — | — | Planned (the code already uses `browser ?? chrome`) |

See [`firefox/README.md`](firefox/README.md) for features, installation, keyboard shortcuts, technical notes and the changelog.

## Quick start (Firefox)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `firefox/manifest.json`.

## Repository layout

```
firefox/   Firefox extension (Manifest V3)
tests/     Manual / automated test pages (see tests/README.md)
```

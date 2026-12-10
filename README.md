# Program Whiteboard

A big, zoomable "big picture" whiteboard for organizing a 13-month surgical PA fellowship program (organizational structure only, no personal data). It is a small Vite + React app built on [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT license), with everything bundled locally: no runtime CDN loads of the whiteboard, React, fonts or Firebase, so it works on networks that block common hosts.

Live (Firebase Hosting): https://workout-tracker-js-14dd2.web.app/whiteboard/

## What you get

- Starter board with frames, sticky notes and arrows: 13-Month Timeline (month 1 to 13, orientation / core rotations / electives / graduation placeholders), Rotations, Faculty & Preceptors (roles only), Recruiting & Interviews (application → screening → interview → ranking → offer), Curriculum & Didactics, Evaluations & Milestones, Accreditation / Admin, and a color legend. Everything is a generic, editable placeholder.
- Works on iPhone Safari (touch pan, pinch zoom) and desktop browsers; add to Home Screen (manifest + apple-touch-icon).
- Saves to `localStorage` first (works signed out and offline), then syncs to Firestore about 2 seconds after the last change when signed in with Google.
- Export PNG / SVG, JSON backup, and JSON import (Excalidraw `.excalidraw` / `.json` files).

## Sync design

Firebase project `workout-tracker-js-14dd2` (the web config is public by design; Firestore rules limit `users/{uid}/**` to that user).

- Main doc: `users/{uid}/trackers/whiteboard` with `{ schema, enc: "lz-base64", rev, fp, chunks, data, updatedAt, bytes }`. The board snapshot (`{elements, files}`) is JSON, compressed with lz-string, stored as base64 text.
- If the compressed snapshot is larger than 400,000 characters it is split into `users/{uid}/trackers/whiteboard-chunks/parts/{i}` and written in one atomic batch with the main doc, so no document gets near Firestore's 1 MiB limit. Anything over about 8 MB is not synced (the status line says so).
- Merging uses Excalidraw's `reconcileElements`; the starter board has deterministic ids so a second device never ends up with duplicate sections. Deleted items are kept as tombstones for 14 days.
- Firestore settings follow the other trackers: `experimentalAutoDetectLongPolling`, persistent cache with memory fallback, `includeMetadataChanges: true`, and the real error text in the status line. Sign-in uses a popup with a redirect fallback for iPhone Home Screen apps.

## Develop

```bash
npm install
npm run dev      # local dev server
npm test         # snapshot codec / chunking tests
npm run build    # copies Excalidraw fonts to public/fonts, then builds to site/
```

`site/` is build output (not committed here). Copy it into the Firebase Hosting `public/whiteboard/` folder and deploy. The app uses Vite `base: "./"`, so it works from any sub-folder.

Icons (`public/icon-192.png`, `icon-512.png`, `apple-touch-icon.png`) are simple generated PNGs. They are not stored in this repo (the GitHub connector can only commit text), so run `python3 scripts/make-icons.py` (needs Pillow) before `npm run build`; the live site already has them.

## License

The app code here is yours to use. Excalidraw is MIT licensed. (tldraw was evaluated first, but its current license requires a license key in production, and a hobby key has to be requested from tldraw, so Excalidraw was used instead.)

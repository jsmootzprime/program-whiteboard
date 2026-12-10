// Copies Excalidraw's fonts into public/fonts so nothing loads from a CDN at runtime.
// (The big CJK fallback font "Xiaolai" is left out to keep the site small.)
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
const src = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
const dst = "public/fonts";
rmSync(dst, { recursive: true, force: true });
mkdirSync(dst, { recursive: true });
for (const d of readdirSync(src)) if (d !== "Xiaolai") cpSync(`${src}/${d}`, `${dst}/${d}`, { recursive: true });
console.log("fonts copied");

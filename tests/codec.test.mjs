import assert from "node:assert";
import { encodeSnapshot, decodeSnapshot, splitChunks, CHUNK } from "../src/sync.js";
// realistic: many elements with random-ish content
const els = Array.from({ length: 4000 }, (_, i) => ({ id: "e" + i, type: "rectangle", x: i * 7.3, y: i * 3.1, width: 180, height: 62, seed: Math.floor(Math.random() * 2 ** 31), versionNonce: Math.floor(Math.random() * 2 ** 31), text: "Note " + i, backgroundColor: "#b2f2bb", strokeColor: "#2f9e44" }));
const snap = { v: 1, elements: els, files: {} };
const str = encodeSnapshot(snap);
console.log("elements:", els.length, "json bytes:", JSON.stringify(snap).length, "compressed:", str.length, "chunks:", splitChunks(str).length);
assert.deepStrictEqual(decodeSnapshot(str), snap);
// chunk round trip with a tiny chunk size and an unicode payload
const u = { v: 1, elements: [{ id: "x", text: "héllo – ✓ 日本語" }], files: {} };
const s2 = encodeSnapshot(u); const parts = splitChunks(s2, 7);
assert.ok(parts.length > 1); assert.deepStrictEqual(decodeSnapshot(parts.join("")), u);
// every chunk must stay far below the 1 MiB Firestore doc limit
assert.ok(CHUNK < 1048576 / 2);
for (const p of splitChunks(str)) assert.ok(p.length <= CHUNK);
console.log("codec tests passed");

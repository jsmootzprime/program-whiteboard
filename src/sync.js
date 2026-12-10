// Firebase Auth + Firestore sync for the whiteboard (bundled via npm, nothing loads from a CDN).
// Doc: users/{uid}/trackers/whiteboard  { schema, enc, rev, fp, chunks, data, updatedAt, bytes }
// If the compressed snapshot is bigger than CHUNK characters it is split into
//   users/{uid}/trackers/whiteboard-chunks/parts/{i}  { i, rev, data }
// so no single Firestore document ever gets near the 1 MiB limit.
import { initializeApp } from "firebase/app";
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut
} from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache,
  doc, collection, onSnapshot, getDocs, writeBatch, serverTimestamp
} from "firebase/firestore";
import LZString from "lz-string";

const firebaseConfig = {
  apiKey: "AIzaSyAWdAIOHZ0rnXyQdqfyRn-CEWyF8DjZX7E", // public by design (identifies the project; rules protect the data)
  authDomain: "workout-tracker-js-14dd2.firebaseapp.com",
  projectId: "workout-tracker-js-14dd2",
  storageBucket: "workout-tracker-js-14dd2.firebasestorage.app",
  messagingSenderId: "93791520259",
  appId: "1:93791520259:web:e558eff0e4a6c8b7b6f036"
};

export const CHUNK = 400000;          // characters per chunk (base64 text, so characters == bytes)
export const MAX_TOTAL = 8000000;     // refuse to sync anything bigger than ~8 MB compressed
const DOC_NAME = "whiteboard";
const DEBOUNCE_MS = 2000;

// ---------- pure helpers (unit-tested in tests/codec.test.mjs) ----------
export function encodeSnapshot(snap) {
  return LZString.compressToBase64(JSON.stringify(snap));
}
export function decodeSnapshot(str) {
  const json = LZString.decompressFromBase64(str);
  if (!json) throw new Error("could not decompress cloud snapshot");
  return JSON.parse(json);
}
export function splitChunks(str, size = CHUNK) {
  const out = [];
  for (let i = 0; i < str.length; i += size) out.push(str.slice(i, i + size));
  return out.length ? out : [""];
}

// createSync wires the app to the cloud.
//  getSnapshot(): {elements, files} to upload (already pruned)
//  getFingerprint(): string identifying the current board contents
//  isPristine(): true while the board is still the untouched starter board
//  applyRemote(remote:{elements,files}, {replace:boolean}): merge/replace the local board
//  onStatus(text, cls): "ok" | "warn" | "" ; onUser(user|null)
export function createSync({ getSnapshot, getFingerprint, isPristine, applyRemote, onStatus, onUser }) {
  const app = initializeApp(firebaseConfig);
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver
  });
  // Long-polling auto-detect helps iOS Safari / proxies where WebChannel streaming silently fails.
  const baseOpts = { experimentalAutoDetectLongPolling: true };
  let db;
  try {
    db = initializeFirestore(app, { ...baseOpts, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch (e) {
    db = initializeFirestore(app, { ...baseOpts, localCache: memoryLocalCache() });
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const clientId = Math.random().toString(36).slice(2, 8);
  let user = null, mainRef = null, unsub = null, slowTimer = null, pushTimer = null;
  let ready = false;            // we have seen the cloud doc (or know there is none)
  let lastCloudFp = null;       // fingerprint of the board as the cloud has it
  let lastRev = null;           // rev we last pushed or applied
  let prevChunks = 0;           // chunk count currently in the cloud
  let pushing = false, pushAgain = false;
  let tooBig = false;

  const email = () => (user && (user.email || "you")) || "";
  const showError = (err) => {
    const code = (err && err.code) || "";
    let t = "Sync problem: " + (code || "error") + (err && err.message ? " - " + String(err.message).slice(0, 140) : "");
    if (code === "auth/unauthorized-domain") t = "Sign-in blocked: add " + location.hostname + " to Firebase Authorized domains.";
    if (code === "auth/configuration-not-found" || code === "auth/operation-not-allowed") t = "Google sign-in isn't turned on yet in Firebase.";
    if (code === "permission-denied") t = "Cloud said no access (Firestore rules).";
    onStatus(t, "warn");
  };

  const signIn = () => {
    onStatus("Signing in…", "");
    signInWithPopup(auth, provider).catch((err) => {
      const code = err && err.code;
      if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/web-storage-unsupported"].includes(code)) {
        return signInWithRedirect(auth, provider);
      }
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") { onStatus("Sign-in cancelled. Saving on this device only.", ""); return; }
      showError(err);
    });
  };
  const doSignOut = () => signOut(auth);
  getRedirectResult(auth).catch(showError);

  const statusFromSnap = (snap) => {
    if (tooBig) return;
    const who = "Signed in as " + email();
    if (snap.metadata.hasPendingWrites) onStatus(who + " · saving…", "warn");
    else if (snap.metadata.fromCache) onStatus(who + (navigator.onLine ? " · connecting to cloud…" : " · offline, saved on this device"), "warn");
    else onStatus(who + " · synced", "ok");
  };

  async function push() {
    if (!user || !ready || !mainRef) return;
    if (pushing) { pushAgain = true; return; }
    const fp = getFingerprint();
    if (fp === lastCloudFp) return;
    pushing = true;
    try {
      const snapObj = getSnapshot();
      const str = encodeSnapshot(snapObj);
      if (str.length > MAX_TOTAL) {
        tooBig = true;
        onStatus("Signed in as " + email() + " · board too large to sync (" + (str.length / 1e6).toFixed(1) + " MB). Saved on this device. Remove big images.", "warn");
        return;
      }
      tooBig = false;
      const parts = splitChunks(str);
      const useChunks = parts.length > 1;
      const rev = Date.now() + "-" + clientId;
      const batch = writeBatch(db);
      const chunkDoc = (i) => doc(db, "users", user.uid, "trackers", DOC_NAME + "-chunks", "parts", String(i));
      if (useChunks) parts.forEach((p, i) => batch.set(chunkDoc(i), { i, rev, data: p }));
      for (let i = useChunks ? parts.length : 0; i < prevChunks; i++) batch.delete(chunkDoc(i));
      batch.set(mainRef, {
        schema: 2, enc: "lz-base64", rev, fp, clientId, bytes: str.length,
        chunks: useChunks ? parts.length : 0, data: useChunks ? "" : str, updatedAt: serverTimestamp()
      });
      lastRev = rev; lastCloudFp = fp; prevChunks = useChunks ? parts.length : 0;
      onStatus("Signed in as " + email() + " · saving…", "warn");
      await batch.commit();
    } catch (err) {
      lastCloudFp = null; // retry next time
      showError(err);
    } finally {
      pushing = false;
      if (pushAgain) { pushAgain = false; schedule(300); }
    }
  }
  function schedule(ms = DEBOUNCE_MS) {
    clearTimeout(pushTimer);
    if (!user || !ready) return;
    pushTimer = setTimeout(push, ms);
  }
  // Called by the app after every real change to the board.
  const notifyChanged = () => { if (user && ready && getFingerprint() !== lastCloudFp) schedule(); };
  const flush = () => { if (user && ready && getFingerprint() !== lastCloudFp) { clearTimeout(pushTimer); push(); } };

  async function handleSnapshot(snap) {
    clearTimeout(slowTimer);
    if (!snap.exists()) {
      // A cache-only "doesn't exist" means we simply haven't heard from the server yet: never upload the
      // starter board over a real cloud board because of that.
      if (snap.metadata.fromCache) { statusFromSnap(snap); return; }
      prevChunks = 0; lastCloudFp = null; ready = true;
      statusFromSnap(snap);
      schedule(300); // nothing in the cloud yet: upload this device's board
      return;
    }
    const d = snap.data();
    prevChunks = d.chunks || 0;
    if (d.rev && (d.rev === lastRev)) { ready = true; statusFromSnap(snap); return; } // echo of our own write
    try {
      let str = d.data;
      if (d.chunks > 0) {
        const cs = await getDocs(collection(db, "users", user.uid, "trackers", DOC_NAME + "-chunks", "parts"));
        const parts = cs.docs.map((x) => x.data()).filter((x) => x.rev === d.rev).sort((a, b) => a.i - b.i);
        if (parts.length !== d.chunks) throw new Error("incomplete cloud snapshot (" + parts.length + "/" + d.chunks + " parts)");
        str = parts.map((p) => p.data).join("");
      }
      const remote = decodeSnapshot(str);
      lastRev = d.rev;
      applyRemote(remote, { replace: isPristine() });
      lastCloudFp = d.fp || null;
      ready = true;
      // If merging left something the cloud doesn't have, push it.
      if (getFingerprint() !== d.fp) schedule(500);
      statusFromSnap(snap);
    } catch (err) {
      ready = true;
      showError(err);
    }
  }

  onAuthStateChanged(auth, (u) => {
    if (unsub) { unsub(); unsub = null; }
    clearTimeout(slowTimer); clearTimeout(pushTimer);
    user = u; ready = false; lastCloudFp = null; lastRev = null; prevChunks = 0; mainRef = null; tooBig = false;
    onUser(u ? { email: u.email, uid: u.uid } : null);
    if (!u) { onStatus("Saving on this device only. Sign in to sync across devices.", ""); return; }
    onStatus("Signed in as " + email() + " · connecting…", "warn");
    mainRef = doc(db, "users", u.uid, "trackers", DOC_NAME);
    slowTimer = setTimeout(() => {
      if (!ready) onStatus("Signed in as " + email() + " · can't reach the cloud yet. Saved on this device.", "warn");
    }, 12000);
    // includeMetadataChanges:true is essential: with the local cache the first snapshot is fromCache=true,
    // and without it the later "confirmed by server" update is never delivered (status stuck on offline).
    unsub = onSnapshot(mainRef, { includeMetadataChanges: true }, (snap) => { handleSnapshot(snap); }, (err) => { clearTimeout(slowTimer); showError(err); });
  });

  window.addEventListener("online", () => { if (user) onStatus("Signed in as " + email() + " · back online, syncing…", "warn"); });
  window.addEventListener("offline", () => { if (user) onStatus("Signed in as " + email() + " · offline, saved on this device", "warn"); });

  return { signIn, signOut: doSignOut, notifyChanged, flush, isSignedIn: () => !!user };
}

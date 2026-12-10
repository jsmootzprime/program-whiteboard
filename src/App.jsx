import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Excalidraw, MainMenu, exportToBlob, exportToSvg, serializeAsJSON, loadFromBlob,
  reconcileElements, CaptureUpdateAction
} from "@excalidraw/excalidraw";
import { buildSeed } from "./seed.js";
import { createSync } from "./sync.js";

const LS_KEY = "program-whiteboard:v1";
const LS_VIEW = "program-whiteboard:view";
const PRUNE_MS = 14 * 24 * 3600 * 1000;

// ---------- helpers ----------
const fpOf = (elements, files) => {
  let h = 5381, n = 0;
  for (const e of elements) {
    const s = e.id + ":" + e.version + ":" + e.versionNonce;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    n++;
  }
  const fk = files ? Object.keys(files).length : 0;
  return n + "-" + fk + "-" + (h >>> 0).toString(36);
};
const liveFiles = (elements, files) => {
  const out = {};
  for (const e of elements) if (!e.isDeleted && e.type === "image" && e.fileId && files && files[e.fileId]) out[e.fileId] = files[e.fileId];
  return out;
};
const loadLocal = () => {
  try { const r = JSON.parse(localStorage.getItem(LS_KEY) || "null"); if (r && Array.isArray(r.elements) && r.elements.length) return r; } catch (e) { /* ignore */ }
  return null;
};
const saveLocal = (rec) => {
  try { localStorage.setItem(LS_KEY, JSON.stringify(rec)); return true; }
  catch (e) { // maybe too big because of images: retry without them
    try { localStorage.setItem(LS_KEY, JSON.stringify({ ...rec, files: {} })); } catch (e2) { /* ignore */ }
    return false;
  }
};
const tombstone = (e) => ({ ...e, isDeleted: true, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() });
const download = async (blob, name) => {
  const file = new File([blob], name, { type: blob.type });
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
const stamp = () => new Date().toISOString().slice(0, 10);

export default function App() {
  const init = useMemo(() => {
    const local = loadLocal();
    if (local) return { elements: local.elements, files: local.files || {}, pristine: !!local.pristine };
    return { elements: buildSeed(), files: {}, pristine: true };
  }, []);

  const apiRef = useRef(null);
  const st = useRef({ pristine: init.pristine, fp: "", files: init.files, saveTimer: null, applying: false, baseline: null });
  const syncRef = useRef(null);
  const [status, setStatus] = useState({ text: "Saving on this device only. Sign in to sync across devices.", cls: "" });
  const [user, setUser] = useState(null);
  const fileInput = useRef(null);

  const allElements = () => (apiRef.current ? apiRef.current.getSceneElementsIncludingDeleted() : init.elements);
  const allFiles = () => (apiRef.current ? apiRef.current.getFiles() : init.files);

  const persistLocal = useCallback(() => {
    const els = allElements();
    saveLocal({ v: 1, elements: els, files: liveFiles(els, allFiles()), pristine: st.current.pristine, savedAt: Date.now() });
  }, []);

  // ----- sync wiring (created once) -----
  useEffect(() => {
    const now = Date.now();
    syncRef.current = createSync({
      getSnapshot: () => {
        const els = allElements().filter((e) => !(e.isDeleted && e.updated && now - e.updated > PRUNE_MS && Date.now() - e.updated > PRUNE_MS));
        return { v: 1, elements: els, files: liveFiles(els, allFiles()) };
      },
      getFingerprint: () => fpOf(allElements(), liveFiles(allElements(), allFiles())),
      isPristine: () => st.current.pristine,
      applyRemote: (remote, { replace }) => {
        const api = apiRef.current;
        if (!api) return;
        const local = api.getSceneElementsIncludingDeleted();
        const merged = replace ? remote.elements : reconcileElements(local, remote.elements, api.getAppState());
        if (remote.files && Object.keys(remote.files).length) api.addFiles(Object.values(remote.files));
        st.current.applying = true;
        api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
        if (replace) { st.current.pristine = false; }
        persistLocal();
        setTimeout(() => { st.current.applying = false; }, 0);
        if (replace) setTimeout(() => api.scrollToContent(api.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.82 }), 50);
      },
      onStatus: (text, cls) => setStatus({ text, cls }),
      onUser: setUser
    });
    const flushAll = () => { clearTimeout(st.current.saveTimer); persistLocal(); if (syncRef.current) syncRef.current.flush(); };
    const vis = () => { if (document.visibilityState === "hidden") flushAll(); };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pagehide", flushAll);
    return () => { document.removeEventListener("visibilitychange", vis); window.removeEventListener("pagehide", flushAll); };
  }, []);

  const onChange = useCallback((elements, appState, files) => {
    const fp = fpOf(elements, null);
    try { localStorage.setItem(LS_VIEW, JSON.stringify({ scrollX: appState.scrollX, scrollY: appState.scrollY, zoom: appState.zoom.value })); } catch (e) { /* ignore */ }
    if (fp === st.current.fp) return;
    const first = st.current.fp === "";
    st.current.fp = fp;
    if (first) return; // initial load
    // "Pristine" = still the untouched starter board. The baseline is taken ~1.5s after load, once Excalidraw has finished
    // normalising the seed (it bumps element versions while restoring), so only real edits flip the flag.
    if (st.current.pristine && st.current.baseline && fp !== st.current.baseline && !st.current.applying) st.current.pristine = false;
    clearTimeout(st.current.saveTimer);
    st.current.saveTimer = setTimeout(persistLocal, 250); // localStorage first
    if (syncRef.current) syncRef.current.notifyChanged(); // then cloud, debounced ~2s
  }, [persistLocal]);

  const onApi = useCallback((api) => {
    apiRef.current = api; window.__wbApi = api;
    setTimeout(() => { st.current.baseline = fpOf(api.getSceneElementsIncludingDeleted(), null); }, 1500);
    const fit = () => api.scrollToContent(api.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.82 });
    // Phones can't zoom out far enough to fit the whole board (Excalidraw's minimum zoom is 10%), so start at a
    // readable zoom on the title + timeline; pinch out for the overview, or tap Fit.
    const phoneView = () => api.updateScene({ appState: { zoom: { value: 0.5 }, scrollX: 10 / 0.5 + 20, scrollY: 72 / 0.5 + 230 }, captureUpdate: CaptureUpdateAction.NEVER });
    const start = window.innerWidth < 700 ? phoneView : fit;
    if (init.pristine) { setTimeout(start, 50); setTimeout(start, 500); } // second pass once the layout has settled (iPhone)
  }, [init]);

  // ----- actions -----
  const replaceBoard = (newEls, newFiles) => {
    const api = apiRef.current; if (!api) return;
    const old = api.getSceneElementsIncludingDeleted();
    const byId = new Map(old.map((e) => [e.id, e]));
    const next = newEls.map((e) => { const ex = byId.get(e.id); return ex ? { ...e, version: Math.max(e.version || 1, ex.version + 1), versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() } : e; });
    const keep = new Set(newEls.map((e) => e.id));
    const dead = old.filter((e) => !keep.has(e.id) && !e.isDeleted).map(tombstone);
    const deadAlready = old.filter((e) => !keep.has(e.id) && e.isDeleted);
    if (newFiles && Object.keys(newFiles).length) api.addFiles(Object.values(newFiles));
    api.updateScene({ elements: [...next, ...dead, ...deadAlready], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    setTimeout(() => api.scrollToContent(api.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.82 }), 50);
  };
  const doReset = () => { if (window.confirm("Replace the whole board with the blank starter layout? (Export a backup first if you want to keep your current board.)")) replaceBoard(buildSeed()); };
  const doFit = () => { const api = apiRef.current; if (api) api.scrollToContent(api.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.82 }); };
  const sceneForExport = () => {
    const api = apiRef.current;
    const elements = api.getSceneElements();
    return { elements, appState: { ...api.getAppState(), exportBackground: true, viewBackgroundColor: "#ffffff" }, files: api.getFiles() };
  };
  const doPng = async () => { const s = sceneForExport(); const blob = await exportToBlob({ ...s, mimeType: "image/png", getDimensions: (w, h) => ({ width: w * 2, height: h * 2, scale: 2 }) }); download(blob, "program-whiteboard-" + stamp() + ".png"); };
  const doSvg = async () => { const s = sceneForExport(); const svg = await exportToSvg({ ...s, exportPadding: 20 }); download(new Blob([svg.outerHTML], { type: "image/svg+xml" }), "program-whiteboard-" + stamp() + ".svg"); };
  const doJson = () => {
    const api = apiRef.current;
    const json = serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), "local");
    download(new Blob([json], { type: "application/json" }), "program-whiteboard-backup-" + stamp() + ".json");
  };
  const doImport = async (ev) => {
    const f = ev.target.files && ev.target.files[0]; ev.target.value = "";
    if (!f) return;
    try {
      const data = await loadFromBlob(f, null, null);
      if (!data.elements || !data.elements.length) throw new Error("no elements in file");
      if (!window.confirm("Replace the current board with \"" + f.name + "\"? (" + data.elements.length + " items)")) return;
      replaceBoard(data.elements, data.files);
    } catch (e) { window.alert("Couldn't import that file: " + (e && e.message ? e.message : e)); }
  };

  const view = useMemo(() => { try { return JSON.parse(localStorage.getItem(LS_VIEW) || "null"); } catch (e) { return null; } }, []);
  const initialData = useMemo(() => ({
    elements: init.elements,
    files: init.files,
    appState: {
      viewBackgroundColor: "#ffffff",
      currentItemFontFamily: 6, currentItemRoughness: 0, currentItemRoundness: "round", currentItemFillStyle: "solid",
      ...(view && !init.pristine ? { scrollX: view.scrollX, scrollY: view.scrollY, zoom: { value: view.zoom } } : {})
    }
  }), []);

  return (
    <>
      <div className="wb-bar">
        <div className="wb-title"><a href="../" title="Back to trackers">‹ Trackers</a><span>Program Whiteboard</span></div>
        <div className={"wb-status " + (status.cls || "")} id="syncStatus">{status.text}</div>
        <div className="wb-actions">
          <button className="primary" id="syncBtn" onClick={() => (user ? syncRef.current.signOut() : syncRef.current.signIn())}>{user ? "Sign out" : "Sign in with Google"}</button>
          <button onClick={doFit} title="Zoom to fit everything">Fit</button>
          <button onClick={doPng}>PNG</button>
          <button onClick={doSvg}>SVG</button>
          <button onClick={doJson}>Backup</button>
          <button onClick={() => fileInput.current.click()}>Import</button>
          <input ref={fileInput} type="file" accept=".json,.excalidraw,application/json" hidden onChange={doImport} />
        </div>
      </div>
      <div className="wb-canvas">
        <Excalidraw
          initialData={initialData}
          excalidrawAPI={onApi}
          onChange={onChange}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: true } }}
          renderTopRightUI={() => null}
          aiEnabled={false}
        >
          <MainMenu>
            <MainMenu.Item onSelect={doReset}>Reset to starter board</MainMenu.Item>
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
            <MainMenu.DefaultItems.ToggleTheme />
            <MainMenu.DefaultItems.Help />
          </MainMenu>
        </Excalidraw>
      </div>
    </>
  );
}

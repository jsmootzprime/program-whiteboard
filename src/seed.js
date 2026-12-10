// Starter board: generic, editable placeholders for how a 13-month fellowship program is organised.
// No personal data and no program-specific facts: everything here is a placeholder to rename, move or delete.
import { convertToExcalidrawElements } from "@excalidraw/excalidraw";

// Section colour = fill (sticky notes) + stroke (frames, note borders).
export const COLORS = {
  timeline:   { fill: "#a5d8ff", stroke: "#1971c2", name: "Timeline" },
  rotations:  { fill: "#b2f2bb", stroke: "#2f9e44", name: "Rotations" },
  faculty:    { fill: "#d0bfff", stroke: "#6741d9", name: "Faculty & Preceptors" },
  recruiting: { fill: "#ffd8a8", stroke: "#e8590c", name: "Recruiting & Interviews" },
  curriculum: { fill: "#99e9f2", stroke: "#0c8599", name: "Curriculum & Didactics" },
  evaluation: { fill: "#ffc9c9", stroke: "#e03131", name: "Evaluations & Milestones" },
  admin:      { fill: "#dee2e6", stroke: "#495057", name: "Accreditation / Admin" },
  milestone:  { fill: "#ffec99", stroke: "#f08c00", name: "Milestone / key date" }
};

export function buildSeed() {
  const sk = [];              // skeletons, in z-order
  const kids = {};            // frame id -> child ids
  const FONT = 6;             // Nunito: clean, Lucidchart-like text
  const add = (s) => { sk.push(s); return s; };
  const pos = {};              // id -> {x,y,w,h}, used to place arrows

  const note = (id, frameId, x, y, w, h, text, c, fontSize = 16) => {
    add({
      type: "rectangle", id, x, y, width: w, height: h,
      backgroundColor: c.fill, strokeColor: c.stroke, fillStyle: "solid", strokeWidth: 2, roughness: 0,
      roundness: { type: 3 },
      label: { text, fontSize, fontFamily: FONT, strokeColor: "#1e1e1e" }
    });
    pos[id] = { x, y, w, h };
    if (frameId) (kids[frameId] ||= []).push(id);
  };
  const text = (x, y, t, fontSize, color = "#1e1e1e", id) =>
    add({ type: "text", id, x, y, text: t, fontSize, fontFamily: FONT, strokeColor: color });
  const frame = (id, x, y, w, h, name, c) => {
    add({ type: "frame", id, x, y, width: w, height: h, name: " ", strokeColor: c.stroke, backgroundColor: "transparent", strokeWidth: 2, roughness: 0, children: [] });
    // Heading is a normal text element (not the frame label) so it scales with zoom and never overlaps at low zoom.
    text(x + 20, y + 10, name, name === "Legend" ? 20 : 26, c.stroke, id + "-h");
    (kids[id] ||= []).push(id + "-h");
  };
  const arrow = (from, to, c = "#495057", dashed = false) => {
    const a = pos[from], b = pos[to];
    const horizontal = b.x >= a.x + a.w - 1 && Math.abs(b.y - a.y) < 20;
    const sx = horizontal ? a.x + a.w : a.x + a.w / 2, sy = horizontal ? a.y + a.h / 2 : a.y + a.h;
    const ex = horizontal ? b.x : b.x + b.w / 2, ey = horizontal ? b.y + b.h / 2 : b.y;
    add({ type: "arrow", x: sx, y: sy, width: ex - sx, height: ey - sy, start: { id: from }, end: { id: to }, endArrowhead: "arrow", strokeColor: c, strokeWidth: 2, roughness: 0, strokeStyle: dashed ? "dashed" : "solid" });
  };

  // ---- Title + legend -------------------------------------------------------
  text(0, -190, "Surgical PA Fellowship: Big Picture", 40, "#1e2a44", "title");
  text(0, -130, "13-month program · organizational structure only (no personal data)", 20, "#495057", "subtitle");
  text(0, -92, "Everything on this board is an editable placeholder. Double-click a note to rename it, drag to move, or use the toolbar to add more.", 16, "#868e96", "hint");

  frame("legend", 1330, -230, 660, 170, "Legend", { stroke: "#868e96" });
  const legendKeys = ["timeline", "rotations", "faculty", "recruiting", "curriculum", "evaluation", "admin", "milestone"];
  legendKeys.forEach((k, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    note("lg-" + k, "legend", 1350 + col * 160, -190 + row * 56, 150, 44, COLORS[k].name, COLORS[k], 13);
  });
  text(1350, -88, "Placeholder text is meant to be replaced.", 14, "#868e96", "lg-note");
  kids.legend.push("lg-note");

  // ---- 13-Month Timeline ----------------------------------------------------
  const TW = 1990;
  frame("f-timeline", 0, 0, TW, 340, "13-Month Timeline", COLORS.timeline);
  const MW = 134, MS = 150, MX = 20;
  for (let m = 0; m < 13; m++) note("m" + (m + 1), "f-timeline", MX + m * MS, 50, MW, 52, "Month " + (m + 1), COLORS.timeline, 18);
  const span = (a, b) => ({ x: MX + (a - 1) * MS, w: (b - a) * MS + MW });
  const phase = (id, a, b, label, c) => { const s = span(a, b); note(id, "f-timeline", s.x, 130, s.w, 76, label, c, 18); };
  phase("p-orient", 1, 1, "Orientation", COLORS.curriculum);
  phase("p-core", 2, 9, "Core rotations (placeholder)", COLORS.rotations);
  phase("p-elect", 10, 12, "Electives (placeholder)", { fill: "#d8f5a2", stroke: "#5c940d" });
  phase("p-grad", 13, 13, "Graduation", COLORS.milestone);
  note("c-mid", "f-timeline", span(6, 8).x, 236, span(6, 8).w, 56, "Mid-program review (placeholder)", COLORS.evaluation, 16);
  note("c-final", "f-timeline", span(11, 13).x, 236, span(11, 13).w, 56, "Final review (placeholder)", COLORS.evaluation, 16);
  text(MX, 305, "Example layout only: resize or move the bars so they match the real calendar.", 14, "#868e96", "tl-hint");
  kids["f-timeline"].push("tl-hint");

  // ---- Row 1: Rotations | Curriculum | Evaluations -------------------------------
  const R1 = 400, FH = 340;
  const C1 = { x: 0, w: 620 }, C2 = { x: 650, w: 620 }, C3 = { x: 1300, w: 690 };
  const grid3 = (fid, col, y0, labels, c) => {
    labels.forEach((t, i) => {
      const r = Math.floor(i / 3), k = i % 3;
      note(fid + "-n" + i, fid, col.x + 20 + k * 200, y0 + r * 84, 180, 62, t, c);
    });
  };

  frame("f-rot", C1.x, R1, C1.w, FH, "Rotations", COLORS.rotations);
  grid3("f-rot", C1, R1 + 50, ["Core rotation A", "Core rotation B", "Core rotation C", "Core rotation D", "Elective rotation", "Call / procedure experience", "Learning objectives per rotation", "Site / location", "Rotation schedule"], COLORS.rotations);

  frame("f-cur", C2.x, R1, C2.w, FH, "Curriculum & Didactics", COLORS.curriculum);
  grid3("f-cur", C2, R1 + 50, ["Weekly didactics", "Simulation / skills lab", "Journal club", "Case conferences / M&M", "Procedure & case logs", "Scholarly / QI project", "Reading list & resources", "Orientation curriculum", "Board / certification prep"], COLORS.curriculum);

  frame("f-eval", C3.x, R1, C3.w, FH, "Evaluations & Milestones", COLORS.evaluation);
  const ev = [["ev1", "Rotation evaluations"], ["ev2", "Competency milestones"], ["ev3", "Mid-program review"], ["ev4", "Final review"]];
  ev.forEach(([id, t], i) => note(id, "f-eval", C3.x + 20 + i * 165, R1 + 60, 140, 70, t, COLORS.evaluation));
  arrow("ev1", "ev2", COLORS.evaluation.stroke); arrow("ev2", "ev3", COLORS.evaluation.stroke); arrow("ev3", "ev4", COLORS.evaluation.stroke);
  kids["f-eval"].push(...[]);
  ["Preceptor feedback", "Self-assessment", "Program evaluation (by fellows)", "Remediation / support plan", "Case & procedure log review", "Graduation requirements"].forEach((t, i) => {
    const r = Math.floor(i / 3), k = i % 3;
    note("ev-x" + i, "f-eval", C3.x + 20 + k * 225, R1 + 170 + r * 78, 200, 60, t, COLORS.evaluation);
  });

  // ---- Row 2: Faculty | Recruiting | Admin ---------------------------------------
  const R2 = R1 + FH + 40;
  frame("f-fac", C1.x, R2, C1.w, FH, "Faculty & Preceptors (roles only)", COLORS.faculty);
  note("fa-pd", "f-fac", C1.x + 220, R2 + 50, 180, 60, "Program Director", COLORS.faculty);
  ["Associate / Assistant Director", "Medical Director", "Program Coordinator"].forEach((t, i) => note("fa-r" + i, "f-fac", C1.x + 20 + i * 200, R2 + 150, 180, 60, t, COLORS.faculty));
  ["Clinical Preceptors", "Surgical Faculty / Core Faculty", "Advisory / Education Committee"].forEach((t, i) => note("fa-s" + i, "f-fac", C1.x + 20 + i * 200, R2 + 250, 180, 60, t, COLORS.faculty));
  ["fa-r0", "fa-r1", "fa-r2"].forEach((id) => arrow("fa-pd", id, COLORS.faculty.stroke));

  frame("f-rec", C2.x, R2, C2.w + 0, FH, "Recruiting & Interviews", COLORS.recruiting);
  const steps = ["Application", "Screening", "Interview", "Ranking", "Offer"];
  steps.forEach((t, i) => note("rc" + i, "f-rec", C2.x + 20 + i * 120, R2 + 60, 100, 70, t, COLORS.recruiting, 15));
  for (let i = 0; i < 4; i++) arrow("rc" + i, "rc" + (i + 1), COLORS.recruiting.stroke);
  ["Eligibility & selection criteria", "Interview day format", "Selection committee", "Key dates (placeholder)", "Applicant communications", "Onboarding handoff"].forEach((t, i) => {
    const r = Math.floor(i / 3), k = i % 3;
    note("rc-x" + i, "f-rec", C2.x + 20 + k * 200, R2 + 170 + r * 78, 180, 60, t, COLORS.recruiting);
  });

  frame("f-adm", C3.x, R2, C3.w, FH, "Accreditation / Admin", COLORS.admin);
  ["Accreditation standards", "Self-study / site visit prep", "Policies & handbook", "Budget & funding", "Affiliation agreements", "Credentialing & onboarding", "Compliance & reporting", "Records & documentation", "Annual program review"].forEach((t, i) => {
    const r = Math.floor(i / 3), k = i % 3;
    note("ad" + i, "f-adm", C3.x + 20 + k * 225, R2 + 50 + r * 84, 200, 62, t, COLORS.admin);
  });

  // attach frame children, then convert
  for (const s of sk) if (s.type === "frame") s.children = kids[s.id] || [];
  const els = convertToExcalidrawElements(sk, { regenerateIds: false });

  // Deterministic ids/versions so every device seeds an identical board (no duplicates when syncing).
  const idMap = new Map(els.map((e, i) => [e.id, "seed-" + i]));
  const m = (v) => (v != null && idMap.has(v) ? idMap.get(v) : v);
  return els.map((e, i) => ({
    ...e,
    id: m(e.id), containerId: m(e.containerId), frameId: m(e.frameId),
    boundElements: e.boundElements ? e.boundElements.map((b) => ({ ...b, id: m(b.id) })) : e.boundElements,
    startBinding: e.startBinding ? { ...e.startBinding, elementId: m(e.startBinding.elementId) } : e.startBinding,
    endBinding: e.endBinding ? { ...e.endBinding, elementId: m(e.endBinding.elementId) } : e.endBinding,
    seed: i + 1, version: 1, versionNonce: i + 1, updated: 1
  }));
}

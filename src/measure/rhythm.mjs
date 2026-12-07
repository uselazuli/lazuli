import fs from "node:fs/promises";
import { isOptionsGoal } from "../project/lazuli-md.mjs";

let script;

const round = (n, places = 2) => (n === null ? null : Math.round(n * 10 ** places) / 10 ** places);
// Density keeps three places: a nearly empty section stays above 0 instead of rounding to it.
const roundDensity = (n) => round(n, 3);
const sameMap = (a, b) => a.join(",") === b.join(",");

export const NO_SCROLL_NOTE = "The page does not scroll; rhythm was read on one viewport.";
const UNREAD_START = "The page is taller than ";
const UNREAD_END = ", so the rhythm was not compared with the map.";
// The note for sections left out below a cap; the map and climax evaluators read it to stay silent. Since 1.0.1
// the whole page is read and the note is no longer written; it stays for reports made before.
export const isUnreadNote = (n) => n.startsWith(UNREAD_START) && n.endsWith(UNREAD_END);

// Scroll as a sequence: sections and viewport steps (height, density, scale), the climax, and the
// rhythm map declared for this page in ctx.goals (read-only; shared with every measurer).
// The whole page is read, to the end of its scroll.
export async function measureRhythm(page, ctx = {}) {
  script ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  // Infinity is written into the expression itself: JSON would turn it into null.
  const raw = await page.evaluate(`(${script})({ read: "rhythm", capPx: Infinity, options: ${ctx?.options === true} })`);
  const vh = raw.viewportPx;
  const scale = (px) => (px === null || !raw.bodyPx ? null : px / raw.bodyPx);
  const notes = [];

  const sections = raw.sections.map((s) => ({
    selector: s.selector,
    top: round(s.top),
    height: round(s.height),
    heightVh: vh > 0 ? round(s.height / vh) : null,
    density: roundDensity(s.density),
    // One row of the coverage grid over the section's measured height; four places so a tall section keeps it above 0.
    densityStep: round(s.densityStep ?? null, 4),
    scale: round(scale(s.maxPx)),
  }));
  const steps = raw.steps.map((s, index) => ({ index, top: round(s.top), density: roundDensity(s.density), scale: round(scale(s.maxPx)) }));

  // Climax: the section with the largest scale; ties go to the taller, then to the first.
  let climax = null;
  let best = null;
  raw.sections.forEach((s, index) => {
    const v = scale(s.maxPx);
    if (v === null) return;
    if (best === null || v > best.v || (v === best.v && s.height > raw.sections[best.index].height)) best = { v, index };
  });
  // Its position is where the largest type itself sits, not the middle of the section that holds it: a headline at
  // the top of a tall band is met at the top. A section read without that place falls back to its middle.
  if (best !== null && raw.measuredPx > 0) {
    const s = raw.sections[best.index];
    const at = Number.isFinite(s.maxAt) ? Math.min(s.maxAt, raw.measuredPx) : s.top + Math.min(s.height, raw.measuredPx - s.top) / 2;
    climax = { index: best.index, position: round(at / raw.measuredPx), ...(s.maxSelector ? { selector: s.maxSelector } : {}) };
  }

  const goals = ctx?.goals ?? [];
  const first = goals.find((g) => Array.isArray(g.rhythm) && g.rhythm.length > 0);
  const declared = first ? { piece: first.piece, beats: [...first.rhythm] } : null;
  if (first) {
    for (const g of goals) {
      if (g !== first && Array.isArray(g.rhythm) && g.rhythm.length > 0 && !sameMap(g.rhythm, first.rhythm)) {
        notes.push(`Goals ${first.piece} and ${g.piece} declare different rhythm maps for this page; ${first.piece} was used.`);
      }
    }
  }

  // A page covered only by options goals, none with a Rhythm line: the map belongs to the chosen page, not to a folder of options.
  const optionsOnly = goals.length > 0 && goals.every(isOptionsGoal) && declared === null;
  if (optionsOnly) {
    notes.push(`The goals of this page cover a folder of options (${goals.map((g) => g.piece).join(", ")}) and none has a Rhythm line, so the rhythm map was not compared; give the chosen page its own goal with a Rhythm line.`);
  }

  if (!raw.scrolls) notes.push(NO_SCROLL_NOTE);
  if (raw.noSections && raw.pinnedContent) notes.push("Content sits in a fixed container and was not measured.");

  return {
    viewportPx: vh,
    pageHeightPx: raw.pageHeightPx,
    measuredPx: raw.measuredPx,
    sections,
    // Unrounded, in section order: rhythm.pace decides "is 0" and its ratio on these; section.density is for display.
    densityRaw: raw.sections.map((s) => s.density),
    steps,
    climax,
    declared,
    hasGoal: goals.length > 0,
    optionsOnly,
    notes,
  };
}

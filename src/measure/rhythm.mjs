import fs from "node:fs/promises";
import { FULL_PAGE_CAP_PX } from "../commands/capture.mjs";

let script;

const round = (n, places = 2) => (n === null ? null : Math.round(n * 10 ** places) / 10 ** places);
// Density keeps three places: a nearly empty section stays above 0 instead of rounding to it.
const roundDensity = (n) => round(n, 3);
const sameMap = (a, b) => a.join(",") === b.join(",");

export const NO_SCROLL_NOTE = "The page does not scroll; rhythm was read on one viewport.";
const UNREAD_START = "The page is taller than ";
const UNREAD_END = ", so the rhythm was not compared with the map.";
// The note for sections left out below the cap; the map and climax evaluators read it to stay silent.
export const isUnreadNote = (n) => n.startsWith(UNREAD_START) && n.endsWith(UNREAD_END);

// Scroll as a sequence: sections and viewport steps (height, density, scale), the climax, and the
// rhythm map declared for this page in ctx.goals (read-only; shared with every measurer).
// Sections that start below the cap are left out (the cap note says how many).
export async function measureRhythm(page, ctx = {}) {
  script ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  const raw = await page.evaluate(`(${script})(${JSON.stringify({ read: "rhythm", capPx: FULL_PAGE_CAP_PX })})`);
  const vh = raw.viewportPx;
  const scale = (px) => (px === null || !raw.bodyPx ? null : px / raw.bodyPx);
  const notes = [];

  const sections = raw.sections.map((s) => ({
    selector: s.selector,
    top: round(s.top),
    height: round(s.height),
    heightVh: vh > 0 ? round(s.height / vh) : null,
    density: roundDensity(s.density),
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
  if (best !== null && raw.measuredPx > 0) {
    const s = raw.sections[best.index];
    const center = s.top + Math.min(s.height, raw.measuredPx - s.top) / 2;
    climax = { index: best.index, position: round(center / raw.measuredPx) };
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

  if (!raw.scrolls) notes.push(NO_SCROLL_NOTE);
  if (raw.noSections && raw.pinnedContent) notes.push("Content sits in a fixed container and was not measured.");
  if (raw.pageHeightPx > FULL_PAGE_CAP_PX) {
    notes.push(`The page is ${raw.pageHeightPx} px tall; rhythm was read on the first ${FULL_PAGE_CAP_PX} px.`);
  }
  if (raw.dropped > 0) {
    const n = raw.dropped === 1 ? "1 section below it was" : `${raw.dropped} sections below it were`;
    notes.push(`${UNREAD_START}${FULL_PAGE_CAP_PX} px; ${n} not read${UNREAD_END}`);
  }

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
    notes,
  };
}

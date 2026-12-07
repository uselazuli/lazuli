import fs from "node:fs/promises";
import { isOptionsGoal } from "../project/lazuli-md.mjs";

// Resolution, not a composition rule: the first view is read as SPACE_CELLS by SPACE_CELLS cells for
// where its empty space sits.
const SPACE_CELLS = 3;
// Listing limit, not a rule cutoff: bleeds and crossings listed (the report notes when it cuts the list).
const MAX_LISTED = 20;

let script;

const round = (n) => (n === null ? null : Math.round(n * 100) / 100);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const unique = (list) => [...new Set(list)];

// First view scale contrast, empty space and focal point; sections and their grid edges; bleeds and crossings.
// Report shape as in LayoutReport, except sections[].left and sections[].right are
// number | null: null (and centered false) for a section with no blocks, which uniformGrid leaves out.
// ctx.options true is the options reading: elements marked data-block are the option blocks (render-options, and
// check-design on a file an options goal covers, whose pieces come from ctx.goals). Any other caller measures a
// finished page, and the marks it carries are ignored and noted.
export async function measureLayout(page, ctx = {}) {
  script ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  const raw = await page.evaluate(`(${script})(${JSON.stringify({ read: "layout", spaceCells: SPACE_CELLS, options: ctx?.options === true })})`);
  const { w, h } = raw.viewport;
  const notes = [];

  // Areas and centers of the first-view blocks are read on their part inside the first view.
  const areas = raw.clipped.map((c) => c.w * c.h);
  const sized = raw.blocks.filter((b) => b.sizePx !== null).map((b) => b.sizePx);
  const textRatio = raw.bodyPx && sized.length ? Math.max(...sized) / raw.bodyPx : null;
  const areaRatio = areas.length >= 2 ? Math.max(...areas) / median(areas) : null;

  let focal = null;
  if (areas.length) {
    // Largest area; ties go to the first block in document order.
    const order = areas.map((a, i) => i).sort((a, b) => areas[b] - areas[a] || a - b);
    const top = order[0];
    const c = raw.clipped[top];
    // The pair of the two largest blocks: the second over the third, and the gap between their boxes
    // (the larger of the gaps across and down; negative when the boxes overlap, the overlap depth).
    const pair = order.length >= 2 ? raw.clipped[order[1]] : null;
    const gap = pair
      ? Math.max(Math.max(c.x, pair.x) - Math.min(c.x + c.w, pair.x + pair.w), Math.max(c.y, pair.y) - Math.min(c.y + c.h, pair.y + pair.h))
      : null;
    focal = {
      selector: raw.blocks[top].selector,
      second: pair ? raw.blocks[order[1]].selector : null,
      dominance: areas.length >= 2 && areas[order[1]] > 0 ? round(areas[top] / areas[order[1]]) : null,
      pairLead: areas.length >= 3 && areas[order[2]] > 0 ? round(areas[order[1]] / areas[order[2]]) : null,
      pairGapPx: round(gap),
      x: round((c.x + c.w / 2) / w),
      y: round((c.y + c.h / 2) / h),
    };
  }

  const emptyCells = raw.emptyCells.map(round);
  if (raw.ground.length) notes.push(`Covers the whole first view, read as ground and not as a block: ${unique(raw.ground).join(", ")}.`);
  if (raw.marks > 0 && ctx?.options !== true) notes.push("This page has data-block marks; check-design measures it as a finished page and ignores them (only a file covered by an options goal is read by its marks).");
  const pieces = (ctx?.goals ?? []).filter(isOptionsGoal).map((g) => g.piece);
  if (ctx?.options === true && pieces.length && raw.byMarks) {
    const named = pieces.length === 1 ? `the options goal "${pieces[0]}"` : `the options goals ${pieces.map((p) => `"${p}"`).join(", ")}`;
    notes.push(`Read as an option (covered by ${named}): its data-block marks are the blocks, as render-options reads them.`);
  } else if (ctx?.options === true && pieces.length && raw.marks > 0) {
    notes.push("This file is covered by an options goal, but none of its data-block marks is in the first view, so it was read as a finished page.");
  }
  if (raw.spaces.length) notes.push(`Space blocks are not counted as figure: ${unique(raw.spaces).join(", ")}.`);
  if (!raw.scrolls) notes.push("The page does not scroll; it was read as one section.");
  if (raw.noSections && raw.pinnedContent) notes.push("Content sits in a fixed container and was not measured.");
  const textOnly = raw.sections.filter((s) => s.textOnly).map((s) => s.selector);
  if (textOnly.length) notes.push(`Grid edges read from text only: ${unique(textOnly).join(", ")}.`);
  if (raw.sideways) notes.push("The page scrolls sideways; blocks past the edge are not counted as bleeds.");
  const listed = (list, what) => {
    const all = unique(list);
    if (all.length > MAX_LISTED) notes.push(`Showing ${MAX_LISTED} of ${all.length} ${what}.`);
    return all.slice(0, MAX_LISTED);
  };

  return {
    viewport: { w, h },
    // Whether the page scrolls sideways (past ALIGN_PX, unless html or body hides that overflow) and its content width.
    sideways: raw.sideways,
    scrollWidth: raw.scrollWidth,
    bodyPx: round(raw.bodyPx),
    blocks: raw.blocks.map((b) => ({ ...b, x: round(b.x), y: round(b.y), w: round(b.w), h: round(b.h), sizePx: round(b.sizePx) })),
    textRatio: round(textRatio),
    areaRatio: round(areaRatio),
    emptyShare: round(raw.emptyShare),
    emptyCells,
    emptySpread: round(Math.max(...raw.emptyCells) - Math.min(...raw.emptyCells)),
    focal,
    sections: raw.sections.map((s) => ({
      selector: s.selector,
      top: round(s.top),
      height: round(s.height),
      left: round(s.left),
      right: round(s.right),
      centered: s.centered,
    })),
    uniformGrid: raw.uniformGrid,
    bleeds: listed(raw.bleeds, "bleeds"),
    crossings: listed(raw.crossings, "crossings"),
    notes,
  };
}

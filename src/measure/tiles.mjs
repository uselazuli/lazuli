import { FULL_PAGE_CAP_PX, FULL_PAGE_CAP_WIDTH_PX } from "../commands/capture.mjs";

// The clips that cover a page from y 0 to its full scroll height, each at most FULL_PAGE_CAP_PX tall (a
// screenshot limit), and at most FULL_PAGE_CAP_WIDTH_PX wide, with a note when the width cap cuts the page.
export async function pageTiles(page, width) {
  const size = await page.evaluate(() => ({
    w: Math.max(document.documentElement.scrollWidth, innerWidth),
    h: Math.max(document.documentElement.scrollHeight, innerHeight),
  }));
  const clipWidth = Math.min(size.w, FULL_PAGE_CAP_WIDTH_PX);
  const notes = [];
  if (clipWidth < size.w) {
    notes.push(`The full capture at ${width} px stops at ${FULL_PAGE_CAP_WIDTH_PX} px wide; the page is ${size.w} px wide.`);
  }
  const tiles = [];
  for (let y = 0; y < size.h; y += FULL_PAGE_CAP_PX) {
    tiles.push({ x: 0, y, width: clipWidth, height: Math.min(FULL_PAGE_CAP_PX, size.h - y) });
  }
  return { tiles, notes };
}

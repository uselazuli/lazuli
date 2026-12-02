#!/usr/bin/env node
// Draws the README contact sheet of the composition pieces: every piece and variant from the committed fixture
// pages in tests/fixtures/components, rendered at 1440 px and cropped to the piece's own section (at most 900 px
// tall), laid out two to a row with its name and, for a variant, the rule it breaks. When a page of a piece shows no
// picture in that crop although its section holds one, or cuts the caption of its first picture in a figure, the
// crop of every page of that piece moves down by the same amount: to the top of the block that holds the pictures
// (the largest one that holds no heading) when that block fits in the crop, or else until the first picture is in
// it, so a piece and its variants are compared on the same band. Writes
// docs/assets/readme/pieces-light.png from the light pages and pieces-dark.png from the .dark.html pages.
// Run by hand before a release, after build-component-fixtures.mjs. The sheet is drawn on Windows: its font stacks
// name Segoe UI, Consolas and Georgia, and another system draws the labels in its fallback fonts.
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser, openTarget } from "../src/browser.mjs";
import { loadPieces } from "../src/components/load.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FIXTURES = join(ROOT, "tests", "fixtures", "components");
const OUT = join(ROOT, "docs", "assets", "readme");

// The order of the pieces on a page, top to bottom.
const ORDER = ["hero", "proof", "offer", "cta", "testimonial", "gallery"];
const VIEW = { width: 1440, height: 900 };
// The tallest crop, and the room kept above the block of pictures or under the first picture when the crop moves.
const CAP = 900;
const BELOW = 32;
// The sheet: two columns, so a cell stays readable when the README shows the image 390 px wide.
const SHEET_WIDTH = 1040;
const PAD = 40;
const GAP = 32;
const CELL = (SHEET_WIDTH - PAD * 2 - GAP) / 2;

const SCHEMES = {
  light: { suffix: "", bg: "#F6F1E7", ink: "#14100C", muted: "#6E6457", rule: "#DCD4C6", lapis: "#23399A", gold: "#8A6516" },
  dark: { suffix: ".dark", bg: "#14100C", ink: "#F6F1E7", muted: "#A39A8C", rule: "#4A4038", lapis: "#9DB0EE", gold: "#E3B755" },
};

const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The section box, the top and bottom of its first picture, and for a picture in a figure the bottom of the figure
// (caption included) and the top and bottom of the largest block around it that holds no heading, from the section top, in
// page pixels.
const measure = (page) =>
  page.evaluate(() => {
    const section = document.querySelector("section[data-piece]");
    const box = section.getBoundingClientRect();
    const img = section.querySelector("img");
    const r = img?.getBoundingClientRect();
    const figure = img?.closest("figure");
    let block = figure;
    while (block && block.parentElement !== section && !block.parentElement.querySelector("h1, h2, h3")) block = block.parentElement;
    return {
      x: box.left + scrollX,
      y: box.top + scrollY,
      width: box.width,
      height: box.height,
      img: r ? { top: r.top - box.top, bottom: r.bottom - box.top } : null,
      fig: figure ? { bottom: figure.getBoundingClientRect().bottom - box.top, blockTop: block.getBoundingClientRect().top - box.top, blockBottom: block.getBoundingClientRect().bottom - box.top } : null,
    };
  });

async function cells(browser, pieces, suffix) {
  const out = [];
  const moved = [];
  for (const piece of pieces) {
    const shots = [];
    try {
      for (const v of [null, ...piece.variants]) {
        const file = join(FIXTURES, `${v ? `${piece.id}--${v.id}` : piece.id}${suffix}.html`);
        const page = await openTarget(browser, file, VIEW.width, { height: VIEW.height });
        shots.push({ page, name: v ? v.id : piece.id, breaks: v?.breaks ?? null, box: await measure(page) });
      }
      const toBlock =
        shots.some(({ box }) => box.fig !== null && box.fig.bottom > CAP) &&
        shots.every(({ box }) => box.fig === null || box.fig.blockBottom - box.fig.blockTop + BELOW <= CAP);
      const offset = toBlock
        ? Math.max(0, ...shots.map(({ box }) => (box.fig === null ? 0 : box.fig.blockTop - BELOW)))
        : Math.max(0, ...shots.map(({ box }) => (box.img === null || box.img.top < CAP ? 0 : Math.min(box.img.bottom + BELOW, box.height) - CAP)));
      if (offset > 0) moved.push(piece.id);
      for (const { page, name, breaks, box } of shots) {
        // Moved to the block, the crop starts there even when it ends up shorter than the tallest crop.
        const top = toBlock ? Math.min(offset, box.height - 1) : Math.min(offset, Math.max(0, box.height - CAP));
        const clip = { x: box.x, y: box.y + top, width: box.width, height: Math.min(CAP, box.height - top) };
        const png = await page.screenshot({ type: "png", fullPage: true, clip });
        out.push({ name, breaks, src: `data:image/png;base64,${png.toString("base64")}` });
      }
    } finally {
      for (const { page } of shots) await page.context().close();
    }
  }
  return { items: out, moved };
}

function sheet({ items, moved }, c, count) {
  const band = moved.length === 0 ? "" : ` The ${moved.length === 1 ? moved[0] : `${moved.slice(0, -1).join(", ")} and ${moved.at(-1)}`} cells show the band that holds the pictures.`;
  const card = `<figure class="card"><p class="kicker">Lazuli components</p><p class="title">${count.pieces} pieces, and ${count.variants} variants that each break one rule on purpose.</p><p class="note">Each one is a test page at 1440 px, cropped to the piece.${band}</p></figure>`;
  const figs = items.map((it) => {
    const second = it.breaks ? `breaks <b>${escape(it.breaks)}</b>` : "the piece";
    return `<figure><img src="${it.src}" alt=""><figcaption><span class="name">${escape(it.name)}</span><span class="what${it.breaks ? " break" : ""}">${second}</span></figcaption></figure>`;
  });
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html, body { margin: 0; background: ${c.bg}; }
body { width: ${SHEET_WIDTH}px; padding: ${PAD}px; box-sizing: border-box; color: ${c.ink}; font-family: "Segoe UI", system-ui, sans-serif; }
.grid { display: grid; grid-template-columns: ${CELL}px ${CELL}px; gap: 44px ${GAP}px; }
figure { margin: 0; }
img { display: block; width: ${CELL}px; height: auto; border-radius: 10px; outline: 1px solid ${c.rule}; }
figcaption { display: flex; flex-direction: column; gap: 2px; margin-top: 14px; font-family: ui-monospace, Consolas, "Cascadia Mono", monospace; }
.name { font-size: 36px; line-height: 44px; font-weight: 600; }
.what { font-size: 30px; line-height: 38px; color: ${c.muted}; }
.what.break { color: ${c.gold}; }
.what b { font-weight: 700; }
.card { display: flex; flex-direction: column; justify-content: flex-end; gap: 14px; padding: 0 8px 8px 0; }
.kicker { margin: 0; font: 600 28px/36px ui-monospace, Consolas, monospace; color: ${c.lapis}; }
.title { margin: 0; font: 400 44px/1.15 Georgia, "Times New Roman", serif; letter-spacing: -0.01em; }
.note { margin: 0; font-size: 28px; line-height: 36px; color: ${c.muted}; }
</style></head><body><div class="grid">${[card, ...figs].join("")}</div></body></html>`;
}

const { pieces: loaded, problems } = await loadPieces();
if (problems.length > 0) throw new Error(problems.join("\n"));
const missing = loaded.map((p) => p.id).filter((id) => !ORDER.includes(id));
if (missing.length > 0) throw new Error(`readme-pieces: no place in ORDER for ${missing.join(", ")}`);
const absent = ORDER.filter((id) => !loaded.some((p) => p.id === id));
if (absent.length > 0) throw new Error(`readme-pieces: ORDER names ${absent.join(", ")}, but no such piece was loaded`);
const pieces = ORDER.map((id) => loaded.find((p) => p.id === id));
const count = { pieces: pieces.length, variants: pieces.reduce((n, p) => n + p.variants.length, 0) };

await mkdir(OUT, { recursive: true });
const browser = await openBrowser();
try {
  for (const [scheme, c] of Object.entries(SCHEMES)) {
    const items = await cells(browser, pieces, c.suffix);
    const context = await browser.newContext({ viewport: { width: SHEET_WIDTH, height: 800 }, colorScheme: scheme });
    try {
      const page = await context.newPage();
      await page.setContent(sheet(items, c, count), { waitUntil: "load" });
      const file = join(OUT, `pieces-${scheme}.png`);
      await writeFile(file, await page.screenshot({ type: "png", fullPage: true }));
      console.log(`${file}: ${(await stat(file)).size} bytes; moved down: ${items.moved.join(", ") || "none"}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

// The layouts of the gallery section: what each one is made of and lists (static), what add gives for a layout made
// of elements, a render of every layout and of each layout's variant markup in a real browser (no console error,
// nothing hidden at rest in the first view, every data-element a loaded element, complete with JavaScript off), every
// layout with no piece, one piece and three hundred pieces (CR9 to CR11) at 1440 and 390, how each layout moves
// (the coverflow centers the piece it lands on, the strip and the coverflow scroll natively from the keyboard, the
// filter hides kinds with no script, the immersive scroll keeps the page's own scroll and stands still under reduced
// motion, the grid opens the lightbox), the long fixture copy at 390, and the default through check-design on Swiss
// at 1440.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { add } from "../src/commands/add.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { withDeps } from "../src/components/load.mjs";
import { itemScripts, itemElements } from "../src/commands/show-catalog.mjs";
import { barePage, copyFonts, lazuliMdFor, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { dataElements, defaultOnSwiss, open, pagesIn } from "./helpers/sections.mjs";

const FIX = fileURLToPath(new URL("./fixtures/components/", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-gallery-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const gallery = pieces.find((p) => p.id === "gallery");
const layout = (id) => gallery.layouts.find((l) => l.id === id);

const LAYOUTS = ["default", "masonry", "coverflow", "horizontal-scroll", "filter-grid", "immersive-scroll", "grid-lightbox"];
const VARIANTS = { default: ["gallery-wall"], masonry: ["gallery-wall"], "grid-lightbox": ["gallery-wall"] };
const ELEMENTS = {
  masonry: ["image-frame"],
  coverflow: ["carousel"],
  "horizontal-scroll": ["carousel"],
  "filter-grid": ["filter-chip", "image-frame"],
  "immersive-scroll": ["parallax-layer"],
  "grid-lightbox": ["lightbox"],
};
// Where the pieces of each layout are listed: one piece per line of the markup.
const LIST = {
  masonry: ".gallery-mason__works",
  coverflow: '[data-part="track"]',
  "horizontal-scroll": '[data-part="track"]',
  "filter-grid": ".gallery-sort__works",
  "immersive-scroll": ".gallery-deep__works",
  "grid-lightbox": '[data-part="grid"]',
};
const EMPTY = {
  masonry: ".gallery-mason__empty",
  coverflow: ".gallery-flow__empty",
  "horizontal-scroll": ".gallery-strip__empty",
  "filter-grid": ".gallery-sort__empty",
  "immersive-scroll": ".gallery-deep__empty",
  "grid-lightbox": ".gallery-view__empty",
};
// A selector list split at its own commas, not at those inside :is() or :has().
const topLevel = (list) => {
  const out = [""];
  let depth = 0;
  for (const c of list) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) out.push("");
    else out[out.length - 1] += c;
  }
  return out;
};

test("gallery lists its layouts, the default first, each with the elements it is made of and the variants that apply", () => {
  assert.deepEqual(gallery.layouts.map((l) => l.id), LAYOUTS);
  for (const l of gallery.layouts) {
    assert.deepEqual(l.variants, VARIANTS[l.id] ?? [], `${l.id} variants`);
    assert.deepEqual(l.elements, ELEMENTS[l.id] ?? [], `${l.id} elements`);
    if (l.id === "default") continue;
    assert.match(l.html.trim(), new RegExp(`^<!--[\\s\\S]*?-->\\s*<section data-piece="gallery" data-layout="${l.id}"`), `${l.id} markup root`);
    const used = new Set(withDeps(l.uses).map((e) => e.id));
    for (const markup of [l.html, ...Object.values(l.variantHtml)]) {
      for (const e of dataElements(markup)) assert.ok(used.has(e), `${l.id}: data-element ${e} is not a listed element`);
    }
    for (const e of l.elements) assert.ok(dataElements(l.html).includes(e), `${l.id}: lists ${e} but the markup holds none`);
    const selectors = l.css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@[a-z-]+[^{]*\{/g, "").match(/[^{}]+(?=\{)/g) ?? [];
    for (const s of selectors.flatMap(topLevel).map((x) => x.trim()).filter(Boolean)) {
      assert.ok(s.includes(`[data-layout="${l.id}"]`), `${l.id}: the selector ${s} is not scoped to the layout`);
    }
    // Pictures are shown as drawn (CR14): no filter and no blend mode in a layout.
    assert.doesNotMatch(l.css, /(^|[;\s{])(filter|mix-blend-mode|backdrop-filter)\s*:/m, `${l.id} recolors a picture`);
  }
});

test("the default keeps no expected list, and no layout hint copies another's reason or lists CR7 or CR8", () => {
  assert.equal(gallery.layouts[0].expected, undefined);
  const reasons = [...gallery.expected.hint.map((h) => h.reason)];
  for (const l of gallery.layouts.slice(1)) {
    for (const h of l.expected?.hint ?? []) {
      assert.ok(!["CR7", "CR8"].includes(h.rule), `${l.id} lists ${h.rule}`);
      reasons.push(h.reason);
    }
  }
  assert.ok(reasons.every((r) => r.length > 40));
  assert.equal(new Set(reasons).size, reasons.length, "a hint reason copied from another");
});

test("the strip and the coverflow are the carousel element, whose track takes keyboard focus; the grid is the lightbox", () => {
  for (const id of ["coverflow", "horizontal-scroll"]) {
    assert.match(layout(id).html, /<section data-element="carousel" data-form="slides"[^>]*><div data-part="track" id="[a-z-]+" tabindex="0">/, id);
  }
  assert.match(layout("coverflow").css, /scroll-snap-align: center;/);
  assert.match(layout("grid-lightbox").html, /<div data-element="lightbox" data-form="grid"/);
  // The filter needs no script: every piece names its kind by the place of its chip.
  const sort = layout("filter-grid").html;
  const chips = (sort.match(/data-part="chip"/g) ?? []).length;
  assert.equal(chips, 4);
  for (const [, k] of sort.matchAll(/data-kind="(\d+)"/g)) assert.ok(Number(k) >= 1 && Number(k) <= chips, k);
  // A line for each of up to eight kinds, so a set of up to eight chips filters with nothing added.
  for (let k = 1; k <= 8; k++) assert.match(layout("filter-grid").css, new RegExp(`\\[data-part="chip"\\]:nth-child\\(${k}\\) input:not\\(:checked\\)\\)[^{]*\\[data-kind="${k}"\\]`), `kind ${k}`);
  // Every shape the markup names is one the CSS draws.
  for (const [, shape] of sort.matchAll(/data-shape="([a-z]+)"/g)) assert.match(layout("filter-grid").css, new RegExp(`\\[data-shape="${shape}"\\]`), `shape ${shape}`);
  // One tile leads the grid, so the layout lists no UR3 hint.
  assert.equal((layout("filter-grid").expected?.hint ?? []).some((h) => h.rule === "UR3"), false);
});

test("every slot of every layout and layout variant has catalog copy", async () => {
  const copy = YAML.parse(await readFile(join(gallery.dir, "catalog.yaml"), "utf8"));
  for (const l of gallery.layouts) {
    for (const markup of [l.html, ...Object.values(l.variantHtml)]) {
      for (const [, slot] of markup.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) assert.ok(copy[slot] !== undefined, `${l.id}: catalog.yaml has no ${slot}`);
    }
  }
});

test("add gives a layout made of elements with their CSS, the runtime and their scripts", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-add-gallery-"));
  try {
    await cp(join(FIX, "LAZULI.md"), join(cwd, "LAZULI.md"));
    const flow = await add({ piece: "gallery", layout: "coverflow", look: "Brut", cwd });
    assert.deepEqual(flow.stylesheets, ["lazuli/tokens.css", "lazuli/icon-button.css", "lazuli/carousel.css", "lazuli/gallery.css"]);
    assert.deepEqual(flow.scripts, ["lazuli/lazuli-motion.js", "lazuli/icon-button.js", "lazuli/carousel.js"]);
    const box = await add({ piece: "gallery", layout: "grid-lightbox", look: "Brut", inline: true, cwd });
    assert.match(box.markup, /\[data-element="lightbox"\]/);
    assert.match(box.markup, /<script>\n[\s\S]*lazuliMotion/);
    const deep = await add({ piece: "gallery", layout: "immersive-scroll", look: "Brut", cwd });
    assert.deepEqual(deep.stylesheets, ["lazuli/tokens.css", "lazuli/parallax-layer.css", "lazuli/gallery.css"]);
    // The parallax layer moves by CSS alone: the runtime comes for the still look, and no element script.
    assert.deepEqual(deep.scripts, ["lazuli/lazuli-motion.js"]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

// --- In a browser ---------------------------------------------------------------------------------------

await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));

// The layout's markup with its pieces set to `count` (one piece per line: the lines that open a list item or a
// slide), cycling through the eight pieces of the catalog.
const ITEM_LINE = /^\s*(<li\b|<div data-part="slide")/;
function withPieces(html, count) {
  const lines = html.split("\n");
  const items = lines.filter((l) => ITEM_LINE.test(l));
  const first = lines.findIndex((l) => ITEM_LINE.test(l));
  const rest = lines.filter((l) => !ITEM_LINE.test(l));
  const fill = Array.from({ length: count }, (_, i) => items[i % items.length]);
  rest.splice(first, 0, ...fill);
  return rest.join("\n");
}

// A page with one layout (or a layout's variant markup) of the gallery alone, as visual-check builds it.
const basePage = pagesIn(dir);
function pageFor(layoutId, { variant, count, item = gallery, ...options } = {}) {
  const l = item.layouts.find((x) => x.id === layoutId);
  let html = variant ? l.variantHtml[variant] : l.html;
  if (count !== undefined) html = withPieces(html, count);
  const css = variant ? `${l.css}\n${item.variants.find((v) => v.id === variant).css}` : l.css;
  return basePage(item, layoutId, { ...options, html, css });
}

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Every element in the first view that holds text or an image, hidden by opacity, visibility or display.
const hiddenAtRest = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.querySelector("section[data-piece]");
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.tagName === "IMG";
      if (!own || el.closest("dialog")) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.push(`${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
    }
    return out;
  });

const cases = [];
for (const l of gallery.layouts.slice(1)) {
  cases.push([l.id, undefined]);
  for (const v of Object.keys(l.variantHtml)) cases.push([l.id, v]);
}

for (const [layoutId, variant] of cases) {
  test(`gallery ${layoutId}${variant ? ` ${variant}` : ""}: renders with no error, nothing hidden at rest, only loaded elements, complete with no script`, { skip: noBrowser, timeout: 120000 }, async () => {
    const url = await pageFor(layoutId, { variant });
    for (const js of [true, false]) {
      const { context, page, errors } = await open(url, { js });
      try {
        assert.deepEqual(errors, [], `errors with js ${js}`);
        assert.deepEqual(await hiddenAtRest(page), [], `hidden at rest with js ${js}`);
        const marked = await page.evaluate(() => [...new Set([...document.querySelectorAll("[data-element]")].map((e) => e.dataset.element))]);
        for (const e of marked) assert.ok(loaded.has(e), `${e} is a loaded element`);
        assert.ok((await sideways(page)) <= 0, "nothing runs off the side at 1440");
      } finally {
        await context.close();
      }
    }
  });
}

// CR9 to CR11: no piece, one piece and three hundred pieces, at 1440 and 390, with the script running.
for (const l of gallery.layouts.slice(1)) {
  test(`gallery ${l.id}: holds no piece, one piece and three hundred pieces at 1440 and 390`, { skip: noBrowser, timeout: 300000 }, async () => {
    for (const count of [0, 1, 300]) {
      const url = await pageFor(l.id, { count });
      for (const width of [1440, 390]) {
        const { context, page, errors } = await open(url, { width, height: width === 390 ? 844 : 900 });
        const at = `${count} pieces at ${width}`;
        try {
          assert.deepEqual(errors, [], at);
          assert.ok((await sideways(page)) <= 0, `${at}: nothing runs off the side`);
          const state = await page.evaluate(
            ({ list, empty }) => {
              const box = (el) => el?.getBoundingClientRect();
              const shown = (el) => !!el && el.checkVisibility() && box(el).height > 0;
              const section = document.querySelector("section[data-piece]");
              const items = [...document.querySelector(list).children];
              const s = box(section);
              const firstPicture = items[0]?.querySelector("img");
              return {
                items: items.length,
                empty: shown(document.querySelector(empty)),
                foot: shown(section.querySelector('[class$="__foot"]')),
                list: shown(document.querySelector(list)),
                firstInside: firstPicture ? box(firstPicture).left >= s.left - 1 && box(firstPicture).width > 0 && box(firstPicture).width <= s.width + 1 : null,
                lastReachable: items.length ? box(items.at(-1)).width > 0 && box(items.at(-1)).height > 0 : null,
                sectionHeight: s.height,
              };
            },
            { list: LIST[l.id], empty: EMPTY[l.id] },
          );
          assert.equal(state.items, count, at);
          if (count === 0) {
            assert.equal(state.empty, true, `${at}: the empty line shows`);
            assert.equal(state.foot, false, `${at}: the note on the pictures leaves with them`);
            assert.ok(state.sectionHeight < 1400, `${at}: the band closes up (${state.sectionHeight}px)`);
          } else {
            assert.equal(state.empty, false, `${at}: the empty line stays out`);
            assert.equal(state.foot, true, `${at}: the note on the pictures shows`);
            assert.equal(state.firstInside, true, `${at}: the first picture sits inside the band`);
            assert.equal(state.lastReachable, true, `${at}: the last piece is laid out, so it can be reached`);
          }
          if (count === 1) {
            // One piece keeps a size: it never shrinks to a fraction of a column nor grows past the screen width.
            const w = await page.evaluate((list) => document.querySelector(list).children[0].querySelector("img").getBoundingClientRect().width, LIST[l.id]);
            assert.ok(w >= Math.min(260, width * 0.6), `${at}: the one piece is ${w}px wide`);
          }
        } finally {
          await context.close();
        }
      }
    }
  });
}

test("gallery coverflow: next brings the following piece to the middle of the stage, at full size, its neighbors stepped back", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const width of [1440, 390]) {
    const { context, page, errors } = await open(await pageFor("coverflow"), { width, height: 900, reducedMotion: "reduce" });
    try {
      assert.deepEqual(errors, []);
      await page.locator('[data-part="next"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-part="slide"]')[1].hasAttribute("data-current"));
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const t = document.querySelector('[data-part="track"]').getBoundingClientRect();
        // Only the picture steps back at the sides (its caption keeps its size), so the pictures are measured.
        const [a, b, c] = [...document.querySelectorAll('[data-part="slide"]')].map((s) => s.querySelector('[data-part="picture"]').getBoundingClientRect());
        return { off: Math.abs(b.left + b.width / 2 - (t.left + t.width / 2)), b: b.width, a: a.width, c: c.width, aRight: a.right, cLeft: c.left, tLeft: t.left, tRight: t.right };
      });
      assert.ok(r.off <= 2, `${width}: the current piece sits ${r.off}px off the middle`);
      assert.ok(r.a < r.b && r.c < r.b, `${width}: the neighbors are smaller (${r.a}, ${r.b}, ${r.c})`);
      assert.ok(r.aRight > r.tLeft && r.cLeft < r.tRight, `${width}: both neighbors show at the sides`);
      assert.match(await page.locator('[data-part="counter"]').textContent(), /^2 of 8$/);
    } finally {
      await context.close();
    }
  }
});

test("gallery horizontal scroll and coverflow: the track takes focus and the arrow keys scroll it natively, with or without the script", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const id of ["horizontal-scroll", "coverflow"]) {
    for (const js of [true, false]) {
      const { context, page } = await open(await pageFor(id), { js, reducedMotion: "reduce" });
      try {
        const track = page.locator('[data-part="track"]');
        await track.focus();
        assert.equal(await page.evaluate(() => document.activeElement.dataset.part), "track", `${id} js ${js}`);
        const before = await track.evaluate((t) => t.scrollLeft);
        for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(400);
        const after = await track.evaluate((t) => t.scrollLeft);
        assert.ok(after > before, `${id} js ${js}: the track scrolled (${before} to ${after})`);
      } finally {
        await context.close();
      }
    }
  }
});

test("gallery horizontal scroll: every piece stands on one floor line at one height, each as wide as its drawing", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("horizontal-scroll"));
  try {
    const boxes = await page.evaluate(() => [...document.querySelectorAll('[data-part="slide"] img')].map((i) => ({ h: Math.round(i.getBoundingClientRect().height), r: i.getBoundingClientRect().width / i.getBoundingClientRect().height, n: i.naturalWidth / i.naturalHeight })));
    assert.equal(new Set(boxes.map((b) => b.h)).size, 1, JSON.stringify(boxes));
    for (const b of boxes) assert.ok(Math.abs(b.r - b.n) < 0.03, `ratio ${b.r} for a drawing of ${b.n}`);
  } finally {
    await context.close();
  }
});

test("gallery filter grid: unticking a kind hides its pieces with no script, and with none ticked the band says so", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("filter-grid"), { js: false });
  try {
    const shown = () => page.evaluate(() => [...document.querySelectorAll(".gallery-sort__work")].filter((w) => w.checkVisibility()).map((w) => w.dataset.kind).join(""));
    // The status line is a live region: it stays rendered in every state, and only its words come and go.
    const status = () => page.evaluate(() => {
      const p = document.querySelector('.gallery-sort__none[role="status"]');
      return { rendered: getComputedStyle(p).display !== "none", words: p.innerText.trim().length > 0 };
    });
    assert.equal(await shown(), "12231144");
    assert.deepEqual(await status(), { rendered: true, words: false });
    await page.locator('[data-part="chip"]').nth(1).click();
    assert.equal(await shown(), "131144");
    assert.equal(await page.locator(".gallery-sort__none").isVisible(), false);
    assert.deepEqual(await status(), { rendered: true, words: false });
    for (const k of [0, 2, 3]) await page.locator('[data-part="chip"]').nth(k).click();
    assert.equal(await shown(), "");
    assert.equal(await page.locator(".gallery-sort__none").isVisible(), true);
    assert.deepEqual(await status(), { rendered: true, words: true });
    await page.locator('[data-part="chip"]').nth(3).click();
    assert.equal(await shown(), "44");
    assert.deepEqual(await status(), { rendered: true, words: false });
  } finally {
    await context.close();
  }
});

// The grid leaves no hole: the cells the pieces cover fill every row the grid has.
test("gallery filter grid and grid with lightbox: the pieces fill every row of the grid at 1440, 768 and 390", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const [id, list] of [["filter-grid", ".gallery-sort__works"], ["grid-lightbox", '[data-part="grid"]']]) {
    const url = await pageFor(id);
    for (const width of [1440, 768, 390]) {
      const { context, page } = await open(url, { width, height: 900 });
      try {
        const g = await page.evaluate((sel) => {
          const grid = document.querySelector(sel);
          const c = getComputedStyle(grid);
          // `grid-column: span 2` sets the start line to span 2 and leaves the end line auto.
          const span = (a, b) => Math.max(...[a, b].map((v) => (/^span (\d+)$/.test(v) ? Number(v.slice(5)) : 1)));
          const cells = [...grid.children].reduce((n, li) => {
            const s = getComputedStyle(li);
            return n + span(s.gridColumnStart, s.gridColumnEnd) * span(s.gridRowStart, s.gridRowEnd);
          }, 0);
          return { cells, columns: c.gridTemplateColumns.split(" ").length, rows: c.gridTemplateRows.split(" ").length };
        }, list);
        assert.equal(g.cells, g.columns * g.rows, `${id} at ${width}: ${g.cells} cells in ${g.columns} columns and ${g.rows} rows`);
      } finally {
        await context.close();
      }
    }
  }
});

// The last piece of the grid with lightbox, widened over the rest of its row, stands as tall as a one-column piece,
// so its row is as tall as the others.
test("gallery grid with lightbox: the widened last piece is as tall as a one-column piece at 1440, 768 and 390 on Swiss and Studio", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const look of ["Swiss", "Studio"]) {
    const url = await pageFor("grid-lightbox", { look });
    for (const width of [1440, 768, 390]) {
      const { context, page } = await open(url, { width, height: 900 });
      try {
        const h = await page.evaluate(() => {
          const thumbs = [...document.querySelectorAll('[data-part="grid"] > li [data-part="thumb"]')];
          const box = (el) => el.getBoundingClientRect();
          // A one-column piece: the narrowest thumb.
          const one = thumbs.reduce((a, b) => (box(b).width < box(a).width ? b : a));
          const last = thumbs.at(-1);
          return { one: box(one).height, last: box(last).height, wide: box(last).width - box(one).width };
        });
        assert.ok(h.wide > 0, `${look} at ${width}: the last piece is widened (${h.wide}px)`);
        assert.ok(Math.abs(h.last - h.one) <= 0.5, `${look} at ${width}: the last piece is ${h.last}px tall, a one-column piece ${h.one}px`);
      } finally {
        await context.close();
      }
    }
  }
});

// UR3: one tile leads the filter grid at every width, on both looks, with no hint listed for it.
test("gallery filter grid: one tile leads the first view (UR3 passes) at 1440, 768 and 390 on Atelier and Brut", { skip: noBrowser, timeout: 300000 }, async () => {
  for (const look of ["Atelier", "Brut"]) {
    const folder = await mkdtemp(join(dir, `gallery-sort-${look}-`));
    await copyFonts(folder);
    await writeFile(join(folder, "LAZULI.md"), await lazuliMdFor(look));
    const file = join(folder, "gallery.html");
    await writeFile(file, await barePage({ item: gallery, layout: "filter-grid", look: await presetLook(look), theme: "light", rel: "./", scripts: await itemScripts(itemElements(gallery)) }));
    const r = await checkDesign({ target: file, cwd: folder, widths: [1440, 768, 390], browser: await sharedBrowser(), areas: ["ui"], sheets: false, out: join(folder, "report.json") });
    const ur3 = r.findings.filter((f) => f.ruleId === "UR3");
    assert.equal(ur3.length, 3, `${look}: UR3 read at three widths`);
    assert.deepEqual(ur3.filter((f) => f.level !== "pass").map((f) => `${look} ${f.width}: ${f.message}`), []);
  }
});

test("gallery coverflow: the first piece rests at the start edge of the stage, the last one can reach the middle", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const width of [1440, 390]) {
    const { context, page } = await open(await pageFor("coverflow"), { width, height: 900, reducedMotion: "reduce" });
    try {
      const r = await page.evaluate(() => {
        const track = document.querySelector('[data-part="track"]');
        const slides = [...track.querySelectorAll('[data-part="slide"]')];
        const t = track.getBoundingClientRect();
        const first = slides[0].getBoundingClientRect();
        track.scrollLeft = track.scrollWidth;
        const last = slides.at(-1).getBoundingClientRect();
        return { start: first.left - t.left, lastOff: Math.abs(last.left + last.width / 2 - (t.left + t.width / 2)) };
      });
      assert.ok(Math.abs(r.start) <= 2, `${width}: the first piece sits ${r.start}px from the start edge`);
      assert.ok(r.lastOff <= 2, `${width}: the last piece sits ${r.lastOff}px off the middle`);
    } finally {
      await context.close();
    }
  }
});

// The carousel finds the slide a hand scroll settled on reading the slides' snap alignment once, not once per slide.
test("gallery coverflow: a settled hand scroll reads the slides' alignment once", { skip: noBrowser, timeout: 60000 }, async () => {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const read = window.getComputedStyle;
      window.__slideReads = 0;
      window.getComputedStyle = function (el, ...rest) {
        if (el?.dataset?.part === "slide") window.__slideReads++;
        return read.call(this, el, ...rest);
      };
    });
    await page.goto(await pageFor("coverflow"), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => (window.__slideReads = 0));
    await page.locator('[data-part="track"]').evaluate((t) => t.scrollBy({ left: 500, behavior: "instant" }));
    await page.waitForTimeout(400);
    assert.ok((await page.evaluate(() => window.__slideReads)) <= 1, `the slides' style was read ${await page.evaluate(() => window.__slideReads)} times`);
  } finally {
    await context.close();
  }
});

test("gallery immersive scroll: the page keeps its own scroll, and under reduced motion every picture stands at rest", { skip: noBrowser }, async () => {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const { context, page } = await open(await pageFor("immersive-scroll"), { reducedMotion });
    try {
      const hijack = await page.evaluate(() => ["html", "body"].map((s) => getComputedStyle(document.querySelector(s))).some((c) => c.overflowY === "hidden" || c.scrollSnapType !== "none"));
      assert.equal(hijack, false);
      await page.mouse.move(700, 450);
      await page.mouse.wheel(0, 900);
      await page.waitForFunction(() => scrollY > 600);
      const layers = await page.evaluate(() => [...document.querySelectorAll('[data-part="layer"]')].map((l) => getComputedStyle(l).animationName));
      if (reducedMotion === "reduce") assert.deepEqual([...new Set(layers)], ["none"]);
    } finally {
      await context.close();
    }
  }
});

test("gallery grid with lightbox: a press on a piece opens it whole in the viewer; with no script it is a link to the picture", { skip: noBrowser }, async () => {
  const url = await pageFor("grid-lightbox");
  const { context, page, errors } = await open(url);
  try {
    await page.locator('[data-part="thumb"]').nth(2).click();
    const dialog = page.locator('[data-element="lightbox"] dialog');
    await dialog.waitFor({ state: "visible" });
    assert.equal(await page.locator('[data-part="picture"]').getAttribute("src"), await page.locator('[data-part="thumb"]').nth(2).getAttribute("href"));
    assert.match(await page.locator('[data-part="picture"]').getAttribute("alt"), /^Drawing of a front wheel/);
    assert.match(await page.locator('[data-part="counter"]').first().textContent(), /^3 of 8$/);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
  const off = await open(url, { js: false });
  try {
    const first = off.page.locator('[data-part="thumb"]').first();
    assert.equal(await first.getAttribute("href"), await first.locator("img").getAttribute("src"));
  } finally {
    await off.context.close();
  }
});

// The long copy of copy.yaml (gallery-layouts) over the catalog copy, at 390 px: nothing runs off the side.
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
test("gallery: every layout holds the long fixture copy at 390 with nothing running off the side", { skip: noBrowser, timeout: 120000 }, async () => {
  const long = longCopy["gallery-layouts"]?.en;
  assert.ok(long && Object.keys(long).length > 0, "copy.yaml has gallery-layouts");
  const tmp = await mkdtemp(join(dir, "gallery-long-"));
  await cp(gallery.dir, tmp, { recursive: true });
  const catalog = YAML.parse(await readFile(join(gallery.dir, "catalog.yaml"), "utf8"));
  await writeFile(join(tmp, "catalog.yaml"), YAML.stringify({ ...catalog, ...long }));
  for (const l of gallery.layouts.slice(1)) {
    const url = await pageFor(l.id, { theme: "dark", look: "Brut", item: { ...gallery, dir: tmp } });
    const { context, page, errors } = await open(url, { width: 390, height: 844 });
    try {
      assert.deepEqual(errors, [], l.id);
      const wide = await sideways(page);
      assert.ok(wide <= 0, `${l.id}: ${wide}px run off the side at 390`);
    } finally {
      await context.close();
    }
  }
});

// The default through check-design on Swiss at 1440: no fail, only the listed hints.
test("gallery: the default passes check-design on Swiss at 1440 with only its listed hints", { skip: noBrowser, timeout: 300000 }, async () => {
  const r = await defaultOnSwiss(dir, gallery);
  assert.deepEqual(r.fails, []);
  assert.deepEqual(r.unchecked, []);
  assert.deepEqual(r.unlisted, []);
});

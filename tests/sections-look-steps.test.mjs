// How some section layouts answer the look and the width, in a real browser:
//
// - features, capability table and sticky index: on a type whose scale the look data marks steep (--lz-scale-steep)
//   the headline climbs two steps fewer, so at 1440, 768 and 390 a line holds more than one word and no word is broken
//   across lines; on every other type it keeps the top step. Every type entry is measured, on Swiss with its type
//   swapped, and Kinetic as it ships.
// - gallery, coverflow: only the pictures at the sides step back; every caption keeps the text size, and the
//   pictures stand on one floor line, so the captions start on one line.
// - offer, comparison table: on a phone the columns are sized around the table element's own fade, one property.
// - The headings floored at -0.02em keep the floor under the grotesk looks too (Brut, Swiss), as under Kinetic.
//
// Each page holds the section alone in a preset on the synthetic Brand, as visual-check builds it.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { BRAND_DIR, barePage, copyFonts, loadItems } from "../scripts/look-pages.mjs";
import { resolveTheme, tokensCss } from "../src/commands/add.mjs";
import { itemElements, itemScripts } from "../src/commands/show-catalog.mjs";
import { kitLook } from "../src/look/load.mjs";
import { resolveLook } from "../src/look/resolve.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";
import { KIT_COMPONENTS_DIR } from "../src/components/load.mjs";
import { noBrowser } from "./helpers/browser.mjs";
import { open, pagesIn } from "./helpers/sections.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-look-steps-"));
after(() => rm(dir, { recursive: true, force: true }));
await copyFonts(dir);
const { pieces } = await loadItems();
const piece = (id) => pieces.find((p) => p.id === id);
const pageFor = pagesIn(dir);

// Swiss with its type swapped for one type entry of the look data, resolved on the synthetic Brand.
const lookData = kitLook();
const TYPES = Object.keys(lookData.axes.type);
const steep = (type) => lookData.axes.type[type]["--lz-scale-steep"];
const brandMd = await readLazuliMd(BRAND_DIR);
const brandTheme = resolveTheme(brandMd.brand, undefined, []);
async function swissPage(item, layout, type) {
  const axes = { ...lookData.presets.Swiss, type };
  const r = resolveLook({ axes }, { brand: brandMd.brand, theme: brandTheme, problems: [] });
  const look = { name: `Swiss with ${type}`, axes, tokens: r.tokens, dark: r.dark, light: r.light ?? null, css: tokensCss(r), notes: r.notes };
  const html = await barePage({ item, layout, look, theme: "light", rel: "./", scripts: await itemScripts(itemElements(item)) });
  const file = join(dir, `${item.id}--${layout}--swiss-${type}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

// The lines of an element's text and whether a word runs over two of them: each word's own boxes, by line top.
const lineWords = (page, selector) =>
  page.locator(selector).first().evaluate((el) => {
    const text = el.firstChild;
    const words = [...text.textContent.matchAll(/\S+/g)];
    const range = document.createRange();
    const tops = new Set();
    const broken = [];
    for (const w of words) {
      range.setStart(text, w.index);
      range.setEnd(text, w.index + w[0].length);
      const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      if (lines.size > 1) broken.push(w[0]);
      for (const t of lines) tops.add(t);
    }
    return { words: words.length, lines: tops.size, broken };
  });

test("every type entry of the look data says whether its scale is steep", () => {
  for (const type of TYPES) assert.ok(["yes", "no"].includes(steep(type)), `${type}: ${steep(type)}`);
  assert.ok(TYPES.some((t) => steep(t) === "yes"), "no steep type");
});

test("features on a steep scale: the capability table and sticky index headlines hold more than one word a line, whole, at every width", { skip: noBrowser, timeout: 240000 }, async () => {
  const off = [];
  const looks = [...TYPES.filter((t) => steep(t) === "yes").map((type) => ({ name: `Swiss with ${type}`, url: (l) => swissPage(piece("features"), l, type) })), { name: "Kinetic", url: (l) => pageFor(piece("features"), l, { look: "Kinetic" }) }];
  for (const look of looks) for (const [layout, selector] of [["capability-table", ".features-grid__title"], ["sticky-index", ".features-index__title"]]) {
    const url = await look.url(layout);
    for (const width of [1440, 768, 390]) {
      const { context, page } = await open(url, { width });
      try {
        const r = await lineWords(page, selector);
        if (r.lines >= r.words || r.broken.length > 0) off.push(`${look.name}, ${layout} at ${width}: ${r.words} words on ${r.lines} lines${r.broken.length ? `, broken: ${r.broken.join(", ")}` : ""}`);
      } finally {
        await context.close();
      }
    }
  }
  assert.deepEqual(off, [], off.join("; "));
});

test("features on a mild scale: the capability table and sticky index headlines keep the top step", { skip: noBrowser, timeout: 120000 }, async () => {
  const looks = [...TYPES.filter((t) => steep(t) === "no").map((type) => ({ name: `Swiss with ${type}`, url: (l) => swissPage(piece("features"), l, type) })), { name: "Brut", url: (l) => pageFor(piece("features"), l, { look: "Brut" }) }];
  for (const look of looks) for (const [layout, selector] of [["capability-table", ".features-grid__title"], ["sticky-index", ".features-index__title"]]) {
    const { context, page } = await open(await look.url(layout), { width: 1440 });
    try {
      const s = await page.locator(selector).evaluate((el) => {
        const probe = document.createElement("span");
        probe.style.fontSize = "var(--ft-t6)";
        el.append(probe);
        const t6 = getComputedStyle(probe).fontSize;
        probe.remove();
        return { size: getComputedStyle(el).fontSize, t6 };
      });
      assert.equal(s.size, s.t6, `${layout} on ${look.name}`);
    } finally {
      await context.close();
    }
  }
});

test("gallery coverflow: a caption at the side keeps the text size of the middle one, and every caption starts on one line", { skip: noBrowser }, async () => {
  for (const [look, width] of [["Atelier", 1440], ["Kinetic", 768], ["Atelier", 390]]) {
    const { context, page } = await open(await pageFor(piece("gallery"), "coverflow", { look }), { width, reducedMotion: "reduce" });
    try {
      // A caption's drawn size: its font size times every scale on the way up to the track.
      const [middle, side] = await page.evaluate(() =>
        [...document.querySelectorAll('[data-layout="coverflow"] [data-part="slide"]')].slice(0, 2).map((slide) => {
          const caption = slide.querySelector('[data-part="text"]');
          let drawn = parseFloat(getComputedStyle(caption).fontSize);
          for (let el = caption; el && el !== slide.parentElement; el = el.parentElement) {
            const s = getComputedStyle(el).scale;
            if (s !== "none") drawn *= parseFloat(s);
          }
          return { drawn, top: Math.round(slide.querySelector('[data-part="title"]').getBoundingClientRect().top) };
        }),
      );
      assert.equal(side.drawn, middle.drawn, `${look} ${width}: the side caption is drawn at ${side.drawn} px, the middle one at ${middle.drawn} px`);
      assert.equal(side.top, middle.top, `${look} ${width}: the captions start on one line`);
    } finally {
      await context.close();
    }
  }
});

test("offer comparison table: on a phone the columns are sized around the table's own fade, one registered property", { skip: noBrowser }, async () => {
  const layoutCss = await readFile(join(KIT_COMPONENTS_DIR, "offer", "layouts", "comparison-table.css"), "utf8");
  assert.doesNotMatch(layoutCss, /2\.5r?em/, "the layout repeats the fade's width");
  assert.match(layoutCss, /var\(--table-fade\)/, "the layout reads the table's fade");
  const tableCss = await readFile(join(KIT_COMPONENTS_DIR, "elements", "table", "table.css"), "utf8");
  assert.match(tableCss, /@property --table-fade\s*\{[^}]*syntax:\s*"<length>"/, "the fade is registered as a length");
  assert.equal([...tableCss.matchAll(/--table-fade:\s*[^;]+;/g)].length, 1, "the fade's width is written once");
  const { context, page } = await open(await pageFor(piece("offer"), "comparison-table", { look: "Brut" }), { width: 390, height: 844 });
  try {
    const s = await page.evaluate(() => {
      const table = document.querySelector('.offer-compare [data-element="table"]');
      const box = table.querySelector('[data-part="scroll"]');
      const heads = [...table.querySelectorAll("thead th")];
      const fade = parseFloat(getComputedStyle(table).getPropertyValue("--table-fade"));
      return { fade, box: box.clientWidth, heads: heads.map((h) => h.getBoundingClientRect().width), inHead: heads.map((h) => getComputedStyle(h).getPropertyValue("--table-fade")) };
    });
    assert.ok(s.fade > 0, "the table has a fade");
    assert.equal(new Set(s.inHead).size, 1, `every head reads the same fade: ${s.inHead.join(", ")}`);
    for (const w of s.heads) assert.ok(Math.abs(w - (s.box - s.fade) / 2) <= 1, `a head is ${w} px, half the box less the fade is ${(s.box - s.fade) / 2} px`);
  } finally {
    await context.close();
  }
});

test("the floored headings keep -0.02em under the grotesk looks too (Brut and Swiss track display type at -0.025em)", { skip: noBrowser, timeout: 120000 }, async () => {
  const off = [];
  for (const look of ["Brut", "Swiss"]) {
    for (const [id, selectors] of [["cta", [".cta__title"]], ["offer", [".offer__title", ".offer__now"]], ["proof", [".proof__title", ".proof__value"]]]) {
      const { context, page } = await open(await pageFor(piece(id), "default", { look }), { width: 1440 });
      try {
        for (const sel of selectors) {
          const em = await page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).letterSpacing) / parseFloat(getComputedStyle(el).fontSize));
          if (Math.abs(em - -0.02) > 0.001) off.push(`${look} ${id} ${sel}: ${em.toFixed(4)}em`);
        }
      } finally {
        await context.close();
      }
    }
  }
  assert.deepEqual(off, [], off.join("; "));
});

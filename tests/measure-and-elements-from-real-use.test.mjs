// Small action elements under the WCAG 1.4.12 text spacing override (AP3), in every density: the copy button and
// its siblings that sit in one line of a control (icon-button, kbd, tag). Nothing in an element that clips its
// content may overflow its box, at rest or once the four spacing values apply, in any size, under a compact
// (Ledger), a regular (Swiss) and an airy (Studio) look, wide and narrow.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { openTarget } from "../src/browser.mjs";
import { measureColor } from "../src/measure/color.mjs";
import { measureContent } from "../src/measure/content.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-actions-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form, in a preset look.
async function pageFor(id, form, { look = "Swiss" } = {}) {
  const item = byId(id);
  const html = await barePage({ item, form, look: await presetLook(look), theme: "light", rel: "./", scripts: await itemScripts([item]) });
  const file = join(dir, `${id}--${form}--${look}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, width = 1280 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

// WCAG 2 contrast of two #rrggbb colors.
const lum = (hex) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// The spacing override of AP3, from the rule's own threshold (the norm's four values).
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const ap3 = kit.rules.find((r) => r.id === "AP3").threshold;
const SPACING_CSS =
  `*, *::before, *::after { line-height: ${ap3.lineHeight} !important; letter-spacing: ${ap3.letterSpacing}em !important; word-spacing: ${ap3.wordSpacing}em !important; }` +
  ` p { margin-bottom: ${ap3.paragraphSpacing}em !important; }`;

// Every part of each root of the element that clips (overflow hidden or clip) and shows text, with how far its
// content reaches past its box; the root and its parts in every size the element lists.
const clipOverflow = (page, { id, sizes }) =>
  page.evaluate(({ id, sizes }) => {
    const out = [];
    for (const root of document.querySelectorAll(`[data-element="${id}"]`)) {
      for (const size of sizes.length > 0 ? sizes : [null]) {
        if (size) root.setAttribute("data-size", size);
        for (const el of [root, ...root.querySelectorAll("*")]) {
          const s = getComputedStyle(el);
          if (!/^(hidden|clip)$/.test(s.overflowX) && !/^(hidden|clip)$/.test(s.overflowY)) continue;
          // Text read but not shown (a 1 px live region) is not cut text.
          if (!/\p{L}/u.test(el.textContent) || el.clientWidth <= 1) continue;
          const x = el.scrollWidth - el.clientWidth;
          const y = el.scrollHeight - el.clientHeight;
          if (x > 1 || y > 1) out.push(`${size ?? "-"} ${el.tagName.toLowerCase()}${el.dataset.part ? `[${el.dataset.part}]` : ""} overflows by ${x} x ${y} px`);
        }
      }
    }
    return out;
  }, { id, sizes });

for (const id of ["copy-button", "icon-button", "kbd", "tag"]) {
  for (const look of ["Ledger", "Swiss", "Studio"]) {
    test(`${id} under ${look}: nothing it clips overflows, at rest or under the text spacing override, in every size`, { skip: noBrowser }, async () => {
      const item = byId(id);
      for (const width of [1280, 390]) {
        const { context, page, errors } = await open(await pageFor(id, item.forms[0].id, { look }), { width });
        try {
          const target = { id, sizes: item.sizes ?? [] };
          assert.deepEqual(await clipOverflow(page, target), [], `${id}, ${look}, ${width}, at rest`);
          await page.addStyleTag({ content: SPACING_CSS });
          assert.deepEqual(await clipOverflow(page, target), [], `${id}, ${look}, ${width}, spacing override`);
          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
      }
    });
  }
}

test("copy-button: the done text still rises as it comes in, and once copied nothing overflows under the spacing override", { skip: noBrowser }, async () => {
  for (const look of ["Ledger", "Swiss"]) {
    const { context, page, errors } = await open(await pageFor("copy-button", "value", { look }));
    try {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.addStyleTag({ content: SPACING_CSS });
      await page.locator('[data-element="copy-button"] > button').click();
      await page.waitForFunction(() => document.querySelector('[data-element="copy-button"]').getAttribute("data-state") === "copied");
      const rising = await page.evaluate(() =>
        document.getAnimations().filter((a) => a.animationName === "copy-button-rise" && a.effect?.target?.dataset?.part === "done").length,
      );
      assert.ok(rising > 0, `${look}: the done text rises`);
      await page.waitForFunction(() => document.getAnimations().length === 0, null, { timeout: 5000 });
      assert.equal(await page.locator('[data-element="copy-button"]').getAttribute("data-state"), "copied");
      assert.deepEqual(await clipOverflow(page, { id: "copy-button", sizes: byId("copy-button").sizes }), [], `${look}, copied`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// A table's slots are named by structure (row and column), never by the words of its sample rows, so the markup
// fits any data; the catalog copy keeps the sample words.
test("table: its slots are named by row and column, and the catalog copy still holds the sample words", async () => {
  const table = byId("table");
  const STRUCTURAL = /^(caption|caption-id|sort-note|sort-rising|sort-falling|sort-status|col-\d+|col-\d+-sort|row-\d+-col-\d+|row-\d+-col-\d+-value)$/;
  assert.deepEqual(table.slots.filter((s) => !STRUCTURAL.test(s)), []);
  const rowSlots = table.slots.filter((s) => s.startsWith("row-"));
  assert.ok(rowSlots.length >= 6 * 4, `the rows hold ${rowSlots.length} slots`);
  const { catalogCopy } = await import("../src/commands/show-catalog.mjs");
  const copy = await catalogCopy(table);
  assert.equal(copy["row-1-col-1"], "Cargo bike");
  assert.equal(copy["row-1-col-3-value"], "2026-12-10");
  assert.equal(copy["row-1-col-4-value"], "140");
});

// Text in a scrolling box (a code block's sheet) that runs past the box is measured on the box's own ground, never
// on the page beside the box. The page here is dark and the sheet light, so a reading of the page would fail; the
// block sits in a narrow column, so most of a long line lies beside it.
const LONG = `const route = "${"/api/bookings/workshop".repeat(12)}";`;
async function codeOnDarkPage({ far = false } = {}) {
  const page = await openTarget(await sharedBrowser(), fileURLToPath(await pageFor("code-block", "copy")), 1000);
  await page.evaluate(({ LONG, far }) => {
    for (const el of [document.documentElement, document.body]) el.style.backgroundColor = "#402060";
    document.querySelector('[data-element="code-block"]').style.inlineSize = "360px";
    const code = document.querySelector('[data-element="code-block"] [data-part="sheet"] > code');
    code.textContent = `${code.textContent}\n${LONG}`;
    if (far) {
      code.append(`\n${" ".repeat(60)}`);
      const span = document.createElement("span");
      span.id = "far";
      span.textContent = "scrolled out of view";
      code.append(span);
    }
  }, { LONG, far });
  return page;
}
const codeRows = (r) => r.contrast.filter((c) => /bookings|scrolled out/.test(c.text));

test("contrast: a long line in a code block is read on the sheet, not on the page beside it", { skip: noBrowser }, async () => {
  const page = await codeOnDarkPage();
  try {
    const overflow = await page.evaluate(() => {
      const sheet = document.querySelector('[data-part="sheet"]');
      return sheet.scrollWidth - sheet.clientWidth;
    });
    assert.ok(overflow > 200, `the line runs ${overflow} px past the sheet`);
    const rows = codeRows(await measureColor(page));
    assert.ok(rows.length > 0, "the code is measured");
    assert.deepEqual(rows.filter((r) => !r.pass), [], "no code row fails");
    for (const r of rows) assert.ok(ratio(r.bg, "#402060") > 4, `${r.text}: read on ${r.bg}, not on the page`);
  } finally {
    await page.context().close();
  }
});

test("contrast: text scrolled wholly out of a code block's view is read on the sheet's ground", { skip: noBrowser }, async () => {
  const page = await codeOnDarkPage({ far: true });
  try {
    const outside = await page.evaluate(() => {
      const box = document.querySelector('[data-part="sheet"]').getBoundingClientRect();
      const far = document.getElementById("far").getBoundingClientRect();
      return far.left >= box.right && far.right <= innerWidth;
    });
    assert.ok(outside, "the span sits past the sheet's visible box, inside the view");
    const rows = codeRows(await measureColor(page));
    const far = rows.find((r) => r.text === "scrolled out of view");
    assert.ok(far, "the text that scrolls into view is measured");
    assert.equal(far.pass, true);
    assert.ok(ratio(far.bg, "#402060") > 4, `read on ${far.bg}, not on the page`);
  } finally {
    await page.context().close();
  }
});

// A link whose underline is drawn as a background (the link element) is a link, not a button, so CR2 (button
// labels stay short) never reads a long link label: in a sentence, where the link is inline, and in a section
// layout, where it is a grid item. A link painted with a background that fills it is still a button.
const LONG_LABEL = "how we price a full service for older bikes";
const contentOf = async (url, setup) => {
  const { context, page, errors } = await open(url);
  try {
    await page.evaluate(setup, LONG_LABEL);
    const r = await measureContent(page);
    assert.deepEqual(errors, []);
    return r;
  } finally {
    await context.close();
  }
};
const kindOf = (r, text) => r.items.find((i) => i.text === text)?.kind;

test("content: a link with a background underline in a sentence is a link, a link with a filled background a button", { skip: noBrowser }, async () => {
  const r = await contentOf(await pageFor("link", "underline"), (label) => {
    const p = document.createElement("p");
    p.append("Read ");
    const a = document.createElement("a");
    a.setAttribute("data-element", "link");
    a.setAttribute("data-form", "underline");
    a.href = "#prices";
    a.textContent = label;
    p.append(a, " before you book.");
    const face = document.createElement("a");
    face.href = "#book";
    face.textContent = "Book a repair";
    face.style.cssText = "display: inline-block; padding: 0.5rem 1rem; background-image: linear-gradient(#c2381b, #c2381b); color: #fff";
    document.querySelector("main").append(p, face);
  });
  assert.equal(kindOf(r, LONG_LABEL), "link");
  assert.equal(kindOf(r, "Book a repair"), "button");
  assert.deepEqual(r.buttons.map((b) => b.name), ["Book a repair"]);
});

test("content: the link element as a grid item of a section layout is a link", { skip: noBrowser }, async () => {
  const hero = (await loadItems()).pieces.find((p) => p.id === "hero");
  const html = await barePage({ item: hero, layout: "index-of-links", look: await presetLook("Swiss"), theme: "light", rel: "./", scripts: await itemScripts([hero]) });
  const file = join(dir, `hero--index-of-links--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  const r = await contentOf(pathToFileURL(file).href, (label) => {
    document.querySelector('[data-element="link"]').textContent = label;
  });
  const display = r.items.find((i) => i.text === LONG_LABEL);
  assert.ok(display, "the long link is read");
  assert.equal(display.kind, "link");
  assert.deepEqual(r.buttons.filter((b) => b.name === LONG_LABEL), []);
});

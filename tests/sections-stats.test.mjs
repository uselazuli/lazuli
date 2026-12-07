// The stats, faq and case-study sections: what each layout is made of and lists (static), the effect rows, every
// figure with its source, the default of stats never four equal numbers in a row, every faq answer in the markup, a
// render of every layout in a real browser (no console error, nothing hidden at rest in the first view, every
// data-element a loaded element, complete with JavaScript off, nothing running off the side at 1440 and 390), every
// faq answer reachable with no script, the figures that line up set in tabular lining figures, the long fixture copy
// at 390, the default of each section through check-design on Swiss at 1440.
// Every listed hint showing on some look and width is read by scripts/visual-check.mjs --hints.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { SECTIONS_1_1 } from "../src/commands/add.mjs";
import { KIT_COMPONENTS_DIR, colorLiterals, fontNames, lookTokenDeclarations, rawLiterals, withDeps } from "../src/components/load.mjs";
import { copyFonts, loadItems } from "../scripts/look-pages.mjs";
import { noBrowser } from "./helpers/browser.mjs";
import { dataElements, defaultOnSwiss, open, pagesIn } from "./helpers/sections.mjs";

const FIX = fileURLToPath(new URL("./fixtures/components/", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-stats-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p.layouts.find((l) => l.id === id);
const SECTIONS = ["stats", "faq", "case-study"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));

const LAYOUTS = {
  stats: ["default", "sentence", "year-table", "trend", "one-number"],
  faq: ["default", "accordion", "topics", "search-first", "top-three"],
  "case-study": ["default", "numbers-first", "before-after", "quote-led"],
};
const ELEMENTS = {
  stats: {
    default: ["link"],
    sentence: ["link"],
    "year-table": ["table", "link"],
    trend: ["sparkline", "link"],
    "one-number": ["link"],
  },
  faq: {
    default: ["link", "button"],
    accordion: ["accordion", "link"],
    topics: ["toc", "link"],
    "search-first": ["search-field", "button", "link"],
    "top-three": ["accordion", "link"],
  },
  "case-study": {
    default: ["definition-list", "image-frame", "quote", "link"],
    "numbers-first": ["link"],
    "before-after": ["compare-slider", "link"],
    "quote-led": ["quote", "link"],
  },
};
const HYPOTHESIS = { stats: "CH21", faq: "CH22", "case-study": "CH23" };
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
// Selectors split on the commas between them, not the commas inside :is(), :not() or :has().
const splitSelectors = (list) => {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of list) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  return [...out, cur];
};

test("the three sections load with the effect, the hypothesis row and the default first with no hints of its own rules", async () => {
  const rows = await readFile(join(KIT_COMPONENTS_DIR, "HYPOTHESES.md"), "utf8");
  for (const id of SECTIONS) {
    const p = section(id);
    assert.ok(p, `${id} loads`);
    assert.ok(!SECTIONS_1_1.includes(id), `${id} is new`);
    assert.equal(p.hypothesis, HYPOTHESIS[id]);
    assert.match(p.effect, /^The visitor /, `${id} effect`);
    assert.match(rows, new RegExp(`^\\| ${HYPOTHESIS[id]} \\| ${id}: [^|]+\\| none: an effect is validated by people, never by a measurer \\| [^|]+ \\|$`, "m"), `${id} row`);
    assert.deepEqual(p.expected.fail, [], `${id} expected fail`);
    // A rule of the section is listed only for the full phone column (TR1 at 390), with the readings in its reason.
    for (const h of p.expected.hint.filter((x) => p.rules.includes(x.rule))) {
      assert.equal(h.rule, "TR1", `${id}: ${h.rule} is a rule of the section`);
      assert.deepEqual(h.widths, [390], `${id}: TR1 only at 390`);
      assert.match(h.reason, /characters/, `${id}: TR1 reason gives the readings`);
    }
    for (const h of p.expected.hint.filter((x) => !p.rules.includes(x.rule))) {
      // A rhythm hint (UR5, UR6) is scoped to the widths where the band's beat count differs from the map, and says why.
      if (["UR5", "UR6"].includes(h.rule) && h.widths) {
        assert.match(h.reason, /the map is one per page and the band.s beat count changes with width/, `${id}: ${h.rule}`);
        continue;
      }
      assert.equal(h.reason, `${h.rule} is not ${/^[aeiou]/.test(id) ? "an" : "a"} ${id} rule; it reads the first view of a fixture page that holds only this band`, `${id}: ${h.rule}`);
    }
    assert.equal(p.layouts[0].id, "default", `${id}: the default first`);
    assert.equal(p.layouts[0].expected, undefined, `${id} default`);
    for (const l of p.layouts) {
      for (const h of l.expected?.hint ?? []) assert.ok(!["CR7", "CR8"].includes(h.rule), `${id} ${l.id}: ${h.rule}`);
    }
  }
});

test("the three sections read only the look tokens: no color, font, radius, shadow or duration literal, and set no look token", () => {
  for (const id of SECTIONS) {
    for (const l of section(id).layouts) {
      const name = `${id} ${l.id}`;
      assert.deepEqual(colorLiterals(l.css), [], name);
      assert.deepEqual(fontNames(l.css), [], name);
      assert.deepEqual(rawLiterals(l.css), { radius: [], shadow: [], duration: [] }, name);
      assert.deepEqual(lookTokenDeclarations(l.css), [], name);
    }
  }
});

for (const id of SECTIONS) {
  test(`${id} lists its layouts, the default first, each with the elements it is made of`, () => {
    const p = section(id);
    assert.deepEqual(p.layouts.map((l) => l.id), LAYOUTS[id]);
    for (const l of p.layouts) {
      assert.deepEqual(l.variants, [], `${id} ${l.id} variants`);
      assert.deepEqual(l.elements, ELEMENTS[id][l.id], `${id} ${l.id} elements`);
      const used = new Set(withDeps(l.uses).map((e) => e.id));
      for (const e of dataElements(l.html)) assert.ok(used.has(e), `${id} ${l.id}: data-element ${e} is not a listed element`);
      for (const e of l.elements) assert.ok(dataElements(l.html).includes(e), `${id} ${l.id}: lists ${e} but the markup holds none`);
      assert.ok((l.html.match(/data-primary/g) ?? []).length <= 1, `${id} ${l.id}: one primary action`);
      if (l.id === "default") continue;
      assert.match(l.html.trim(), new RegExp(`^<!--[\\s\\S]*?-->\\s*<section data-piece="${id}" data-layout="${l.id}"`), `${id} ${l.id} markup root`);
      // Layout CSS is scoped to its own layout, so every layout can sit on one catalog page.
      const selectors = noComments(l.css).replace(/@[a-z-]+[^{]*\{/g, "").match(/[^{}]+(?=\{)/g) ?? [];
      for (const s of selectors.flatMap(splitSelectors).map((x) => x.trim()).filter(Boolean)) {
        assert.ok(s.includes(`[data-layout="${l.id}"]`), `${id} ${l.id}: the selector ${s} is not scoped to the layout`);
      }
    }
  });

  test(`every slot of every ${id} layout has catalog copy, and every picture is a synthetic SVG`, async () => {
    const p = section(id);
    const copy = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
    for (const l of p.layouts) {
      for (const [, slot] of l.html.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) assert.ok(copy[slot] !== undefined, `${id} ${l.id}: catalog.yaml has no ${slot}`);
    }
    for (const [slot, value] of Object.entries(copy)) {
      if (/(?:^|-)src$/.test(slot)) {
        assert.match(String(value), /^catalog\/[a-z0-9-]+\.svg$/, `${id}: ${slot} is an SVG file beside the section`);
        assert.match((await readFile(join(p.dir, value), "utf8")).trimStart(), /^<svg[\s>]/, `${id}: ${value} is a synthetic SVG`);
      }
    }
  });
}

// --- Every figure says where it comes from -----------------------------------------------------------------------

// A figure is a slot that ends in -figure, -value or a year (row-N-2025); the figure of a group (lead, stat-2,
// result-3, run-1, row-4, change-2) names its source in a slot of the same group in the same layout.
test("stats and case-study: every figure in every layout carries the source slot of its own group", () => {
  const out = [];
  for (const id of ["stats", "case-study"]) {
    for (const l of section(id).layouts) {
      const groups = new Set();
      for (const [, g] of l.html.matchAll(/\{\{((?:lead|stat-\d|result-\d|run-\d|row-\d))-(?:figure|value|\d{4})\}\}/g)) groups.add(g);
      for (const [, g] of l.html.matchAll(/\{\{(change-\d)-(?:before|after)\}\}/g)) groups.add(g);
      assert.ok(groups.size >= 3, `${id} ${l.id}: holds figures`);
      for (const g of groups) if (!l.html.includes(`{{${g}-source}}`)) out.push(`${id} ${l.id}: ${g} has no source`);
    }
  }
  assert.deepEqual(out, []);
});

test("stats: the default is never four equal numbers in a row, one figure leads and the rest stand in a list", () => {
  const d = section("stats").layouts[0];
  assert.equal((d.html.match(/\{\{lead-figure\}\}/g) ?? []).length, 1, "one lead figure");
  assert.match(d.html, /<dl\b/, "the rest as a list");
  assert.equal((d.html.match(/\{\{stat-\d-figure\}\}/g) ?? []).length, 3, "three list figures");
});

test("stats: no ring or line without its value in text, and no decorative circle in any layout", () => {
  for (const l of section("stats").layouts) {
    assert.doesNotMatch(noComments(l.css), /border-radius:\s*50%/, `${l.id}: no ring`);
    const charts = [...l.html.matchAll(/data-element="sparkline"[\s\S]*?\{\{(run-\d)-points\}\}/g)];
    for (const [, run] of charts) assert.ok(l.html.includes(`{{${run}-value}}`), `${l.id}: ${run} gives its value in text`);
  }
});

test("faq: every layout holds all six answers in the markup, and the default is not an accordion", () => {
  const p = section("faq");
  for (const l of p.layouts) {
    for (const n of [1, 2, 3, 4, 5, 6]) {
      assert.ok(l.html.includes(`{{q${n}}}`), `${l.id}: question ${n}`);
      assert.ok(l.html.includes(`{{a${n}}}`), `${l.id}: answer ${n}`);
    }
  }
  const d = p.layouts[0];
  assert.doesNotMatch(d.html, /<details|data-element="accordion"/, "the default reads every answer open");
  assert.ok(p.layouts.filter((l) => !/<details|data-element="accordion"/.test(l.html)).length >= 3, "not only accordions");
});

test("faq: the sentence on how to ask ends in a full stop in every layout, and a link inside it reads in lower case", async () => {
  const p = section("faq");
  const copy = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
  const fill = (s) => s.replace(/\{\{([a-z0-9-]+)\}\}/g, (_, k) => copy[k] ?? "");
  for (const l of p.layouts) {
    const ask = l.html.match(/<p class="[a-z-]+__ask(?:-text)?">([\s\S]*?)<\/p>/);
    assert.ok(ask, `${l.id}: the ask sentence`);
    const words = fill(ask[1]).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    assert.match(words, /[.?!]$/, `${l.id}: ends in a full stop: ${words}`);
    for (const [, slot] of ask[1].matchAll(/<a\b[^>]*>\{\{([a-z0-9-]+)\}\}<\/a>/g)) {
      const text = copy[slot];
      if (/^[A-Za-z]/.test(text)) assert.match(text, /^[a-z]/, `${l.id}: ${slot} inside the sentence reads in lower case`);
    }
  }
});

test("case-study: every layout names the client in words, and every result its source", async () => {
  const p = section("case-study");
  const copy = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
  for (const l of p.layouts) {
    for (const [, n] of l.html.matchAll(/\{\{result-(\d)-figure\}\}/g)) assert.ok(l.html.includes(`{{result-${n}-source}}`), `${l.id}: result ${n} source`);
  }
  for (const n of [1, 2, 3]) assert.ok(copy[`result-${n}-source`]?.length > 20, `result ${n} source says where it comes from`);
  assert.match(copy["client-line"], /\w/);
});

test("a mark hidden from assistive tech carries no role or name of its own, in every layout of the three sections", () => {
  const out = [];
  for (const id of SECTIONS) {
    for (const l of section(id).layouts) {
      for (const [tag] of l.html.matchAll(/<[a-z]+\b[^>]*aria-hidden="true"[^>]*>/g)) {
        if (/\s(role|aria-label|aria-labelledby)=/.test(tag)) out.push(`${id} ${l.id}: ${tag.slice(0, 90)}`);
      }
    }
  }
  assert.deepEqual(out, []);
});

// --- In a browser --------------------------------------------------------------------------------------------

// A page with one layout of a section alone, as visual-check builds it.
const pageFor = pagesIn(dir);

// Every element in the first view that holds text or an image, hidden by opacity, visibility or display. The answer
// of a closed disclosure is hidden by the browser until it is opened, so it does not count.
const hiddenAtRest = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.querySelector("section[data-piece]");
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.tagName === "IMG";
      if (!own) continue;
      if (el.closest("details:not([open]) > :not(summary)") || el.closest('[data-part="busy"]') || el.closest("[popover]:not(:popover-open)")) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.push(`${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
    }
    return out;
  });

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const id of SECTIONS) {
  for (const layoutId of LAYOUTS[id]) {
    test(`${id} ${layoutId}: renders with no error, nothing hidden at rest, only loaded elements, complete with no script, at 1440 and 390`, { skip: noBrowser, timeout: 120000 }, async () => {
      const url = await pageFor(section(id), layoutId);
      for (const width of [1440, 390]) {
        for (const js of [true, false]) {
          const { context, page, errors } = await open(url, { width, height: width === 390 ? 844 : 900, js });
          try {
            assert.deepEqual(errors, [], `errors at ${width} with js ${js}`);
            assert.deepEqual(await hiddenAtRest(page), [], `hidden at rest at ${width} with js ${js}`);
            const marked = await page.evaluate(() => [...new Set([...document.querySelectorAll("[data-element]")].map((e) => e.dataset.element))]);
            for (const e of marked) assert.ok(loaded.has(e), `${e} is a loaded element`);
            assert.ok((await sideways(page)) <= 0, `nothing runs off the side at ${width} with js ${js}`);
          } finally {
            await context.close();
          }
        }
      }
    });
  }
}

// With no script, every answer of every faq layout is on the page and can be read: shown at rest, or one click on
// its own question away.
test("faq: with no script every answer of every layout can be read, at rest or by opening its question", { skip: noBrowser, timeout: 180000 }, async () => {
  const copy = YAML.parse(await readFile(join(section("faq").dir, "catalog.yaml"), "utf8"));
  for (const layoutId of LAYOUTS.faq) {
    const { context, page } = await open(await pageFor(section("faq"), layoutId), { width: 1440, js: false });
    try {
      for (const n of [1, 2, 3, 4, 5, 6]) {
        const answer = page.locator("section[data-piece] p", { hasText: copy[`a${n}`].slice(0, 40) }).first();
        assert.equal(await answer.count(), 1, `${layoutId}: answer ${n} is in the page`);
        if (!(await answer.isVisible())) {
          await answer.locator("xpath=ancestor::details[1]/summary").click();
        }
        // An opening disclosure grows its answer in over a short transition; the answer is read once it has grown.
        await answer.waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
        assert.ok(await answer.isVisible(), `${layoutId}: answer ${n} can be read`);
      }
    } finally {
      await context.close();
    }
  }
});

// Figures that stand in a column line up: lining tabular figures, whatever the look's own numerals.
test("stats and case-study: the figures that line up are set in lining tabular figures on Atelier", { skip: noBrowser, timeout: 120000 }, async () => {
  const cases = [
    ["stats", "default", "dl data"],
    ["stats", "year-table", "td[data-type='number'], td:has(> data)"],
    ["case-study", "default", "data"],
    ["case-study", "quote-led", "data"],
  ];
  for (const [id, layoutId, sel] of cases) {
    const { context, page } = await open(await pageFor(section(id), layoutId, { look: "Atelier" }), { width: 1440 });
    try {
      const figures = await page.evaluate((s) => [...document.querySelectorAll(`section[data-piece] ${s}`)].map((e) => getComputedStyle(e).fontVariantNumeric), sel);
      assert.ok(figures.length >= 3, `${id} ${layoutId}: figures found`);
      for (const f of figures) assert.match(f, /(?=.*lining-nums)(?=.*tabular-nums)/, `${id} ${layoutId}: ${f}`);
    } finally {
      await context.close();
    }
  }
});

test("faq: in the default the side with the index sticks beside the answers from a laptop up, and scrolls away on a phone", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const width of [1440, 390]) {
    const { context, page } = await open(await pageFor(section("faq"), "default"), { width, height: width === 390 ? 844 : 900 });
    try {
      const position = await page.evaluate(() => getComputedStyle(document.querySelector(".faq__side")).position);
      assert.equal(position, width === 1440 ? "sticky" : "static", `at ${width}`);
    } finally {
      await context.close();
    }
  }
});

test("faq search first: the button stands beside the search box and centered on it by the grid, under it on a phone", { skip: noBrowser, timeout: 120000 }, async () => {
  const css = section("faq").layouts.find((l) => l.id === "search-first").css;
  assert.doesNotMatch(noComments(css), /margin-block-start:\s*calc\([^)]*em/, "no offset matched by hand to the label");
  for (const look of ["Swiss", "Brut"]) {
    for (const width of [1440, 390]) {
      const { context, page } = await open(await pageFor(section("faq"), "search-first", { look }), { width, height: width === 390 ? 844 : 900 });
      try {
        const r = await page.evaluate(() => {
          const box = document.querySelector('.faq-find__search [data-part="box"]').getBoundingClientRect();
          const button = document.querySelector('.faq-find__search > [data-element="button"]').getBoundingClientRect();
          return { box: { top: box.top, bottom: box.bottom, right: box.right, mid: (box.top + box.bottom) / 2 }, button: { top: button.top, left: button.left, mid: (button.top + button.bottom) / 2 } };
        });
        if (width === 1440) {
          assert.ok(r.button.left > r.box.right, `${look} ${width}: beside the box`);
          assert.ok(Math.abs(r.button.mid - r.box.mid) <= 1, `${look} ${width}: centered on the box: ${JSON.stringify(r)}`);
        } else {
          assert.ok(r.button.top >= r.box.bottom, `${look} ${width}: under the box`);
        }
      } finally {
        await context.close();
      }
    }
  }
});

test("stats: in the default the sentence of the lead figure stands beside the figure's digits, not across an empty column, on Swiss and Brut at 1440", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const look of ["Swiss", "Brut"]) {
    const { context, page } = await open(await pageFor(section("stats"), "default", { look }), { width: 1440, height: 900 });
    try {
      const r = await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector(".sts__lead-figure data"));
        const digits = range.getBoundingClientRect();
        const text = document.querySelector(".sts__lead-text").getBoundingClientRect();
        const space = parseFloat(getComputedStyle(document.querySelector("section[data-piece]")).fontSize);
        return { gap: text.left - digits.right, top: text.top < digits.bottom, space };
      });
      assert.ok(r.top, `${look}: the sentence sits beside the figure, not under it`);
      assert.ok(r.gap > 0 && r.gap <= 6 * r.space, `${look}: ${Math.round(r.gap)}px between the digits and their sentence`);
    } finally {
      await context.close();
    }
  }
});

test("stats: in the default the lead figure stands at least one step of the look's scale over every figure of the list, at 1440 and 390", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const width of [1440, 390]) {
    const { context, page } = await open(await pageFor(section("stats"), "default", { look: "Brut" }), { width, height: width === 390 ? 844 : 900 });
    try {
      const r = await page.evaluate(() => {
        const all = [...document.querySelectorAll("section[data-piece] data")].map((e) => parseFloat(getComputedStyle(e).fontSize));
        const scale = parseFloat(getComputedStyle(document.querySelector("section[data-piece]")).getPropertyValue("--lz-scale"));
        return { lead: all[0], rest: all.slice(1), scale };
      });
      assert.equal(r.rest.length, 3);
      assert.ok(r.scale > 1, "the look sets a scale");
      for (const s of r.rest) assert.ok(r.lead >= s * r.scale - 0.5, `at ${width}: lead ${r.lead}px over ${s}px, scale ${r.scale}`);
    } finally {
      await context.close();
    }
  }
});

// No heading or running text inside the band outranks its h2: none is larger, and none as large is heavier, on
// Atelier and Brut at 1440, 768 and 390. A figure (a data element) is the one thing allowed to be larger: it is
// the subject of a stats band and of a result, and the h2 says what it is; so each one let past must be a number
// (a numeric value for machines and a digit in the text shown). A button's label is a control and is not ranked
// against the heading.
test("in every layout no heading or text but a figure outranks the h2 by size or weight, on Atelier and Brut", { skip: noBrowser, timeout: 400000 }, async () => {
  const out = [];
  for (const id of SECTIONS) {
    for (const layoutId of LAYOUTS[id]) {
      for (const look of ["Atelier", "Brut"]) {
        const url = await pageFor(section(id), layoutId, { look });
        for (const width of [1440, 768, 390]) {
          const { context, page } = await open(url, { width, height: width === 390 ? 844 : 900 });
          try {
            const r = await page.evaluate(() => {
              const root = document.querySelector("section[data-piece]");
              const h2 = root.querySelector("h2");
              const read = (cs) => ({ size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight) });
              const top = read(getComputedStyle(h2));
              const over = [];
              const notNumbers = [...root.querySelectorAll("data")].filter((d) => d.checkVisibility() && !(d.value.trim() !== "" && Number.isFinite(Number(d.value)) && /\d/.test(d.textContent))).map((d) => `data "${d.value}" "${d.textContent.trim()}" is not a number`);
              over.push(...notNumbers);
              const beats = (m) => m.size > top.size + 0.5 || (m.size >= top.size - 0.5 && m.weight > top.weight);
              for (const el of root.querySelectorAll("*")) {
                if (el === h2 || h2.contains(el) || el.closest("data") || el.closest('[data-element="button"]') || !el.checkVisibility()) continue;
                if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
                const m = read(getComputedStyle(el));
                if (beats(m)) over.push(`${el.tagName.toLowerCase()}.${el.className} ${m.size}px/${m.weight}: ${el.textContent.trim().slice(0, 30)}`);
              }
              return { top, over };
            });
            for (const o of r.over) out.push(`${id} ${layoutId} ${look} ${width} (h2 ${r.top.size}px/${r.top.weight}): ${o}`);
          } finally {
            await context.close();
          }
        }
      }
    }
  }
  assert.deepEqual(out, []);
});

// The long copy of copy.yaml (<section>-layouts) over the catalog copy, at 390 px: nothing runs off the side.
for (const id of SECTIONS) {
  test(`${id}: every layout holds the long fixture copy at 390 with nothing running off the side`, { skip: noBrowser, timeout: 180000 }, async () => {
    const p = section(id);
    const long = longCopy[`${id}-layouts`]?.en;
    assert.ok(long && Object.keys(long).length > 0, `copy.yaml has ${id}-layouts`);
    const tmp = await mkdtemp(join(dir, `${id}-long-`));
    await cp(p.dir, tmp, { recursive: true });
    const catalog = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
    await writeFile(join(tmp, "catalog.yaml"), YAML.stringify({ ...catalog, ...long }));
    for (const l of p.layouts) {
      const { context, page, errors } = await open(await pageFor({ ...p, dir: tmp }, l.id, { theme: "dark", look: "Brut" }), { width: 390, height: 844 });
      try {
        assert.deepEqual(errors, [], l.id);
        const wide = await sideways(page);
        assert.ok(wide <= 0, `${id} ${l.id}: ${wide}px run off the side at 390`);
      } finally {
        await context.close();
      }
    }
  });
}

// The default of each section through check-design on Swiss at 1440: no fail, no hint but the first-view readings
// it lists.
for (const id of SECTIONS) {
  test(`${id}: the default passes check-design on Swiss at 1440 with no fail and no hint but the first-view readings it lists`, { skip: noBrowser, timeout: 300000 }, async () => {
    const p = section(id);
    assert.ok(p, `${id} loads`);
    const r = await defaultOnSwiss(dir, p);
    assert.deepEqual(r.fails, []);
    assert.deepEqual(r.unchecked, []);
    assert.deepEqual(r.unlisted, []);
  });
}

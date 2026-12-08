// The articles, article, portfolio-index and episodes sections: what each layout is made of and lists (static), the
// effect rows, dates and durations in <time datetime>, the default of articles never cards with a picture and a
// "read more", every project naming its client and year, every play control a real link or button and nothing that
// plays by itself, the long read's table of contents pointing at its own headings, a render of every layout in a real
// browser (no console error, nothing hidden at rest in the first view, every data-element a loaded element, complete
// with JavaScript off, nothing running off the side at 1440 and 390), every list with no item, one item and three
// hundred items (CR9 to CR11), the long read's measure and its table of contents beside the text on a laptop and
// above it on a phone, the long fixture copy at 390, the default of each section through check-design on Swiss at
// 1440.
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
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-articles-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const SECTIONS = ["articles", "article", "portfolio-index", "episodes"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
const catalogOf = async (id) => YAML.parse(await readFile(join(section(id).dir, "catalog.yaml"), "utf8"));

const LAYOUTS = {
  articles: ["default", "index", "featured", "archive", "lines"],
  article: ["default", "margin-notes", "picture-led", "chapters"],
  "portfolio-index": ["default", "index", "lead-case", "by-discipline", "filter", "outcomes"],
  episodes: ["default", "seasons", "video"],
};
const ELEMENTS = {
  articles: {
    default: ["link"],
    index: ["link"],
    featured: ["image-frame", "link"],
    archive: ["table", "link"],
    lines: ["quote", "link"],
  },
  article: {
    default: ["toc", "image-frame", "quote", "link"],
    "margin-notes": ["toc", "image-frame", "quote", "link"],
    "picture-led": ["image-frame", "toc", "quote", "link"],
    chapters: ["toc", "image-frame", "quote", "link"],
  },
  "portfolio-index": {
    default: ["image-frame", "link"],
    index: ["table", "link"],
    "lead-case": ["image-frame", "link"],
    "by-discipline": ["image-frame", "link"],
    filter: ["filter-chip", "image-frame", "link"],
    outcomes: ["link"],
  },
  episodes: {
    default: ["button", "link"],
    seasons: ["link"],
    video: ["video-frame", "link"],
  },
};
const HYPOTHESIS = { articles: "CH27", article: "CH28", "portfolio-index": "CH29", episodes: "CH30" };
// The sections whose layouts are lists of things (CR9 to CR11): each item is a line of the markup carrying the class
// <block>__item, and each layout has a line <block>__empty that shows only when no item is left.
const LISTS = ["articles", "portfolio-index", "episodes"];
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

test("the four sections load with the effect, the hypothesis row and the default first with no hints of its own rules", async () => {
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
    // A rule that is not the section's: the standard first-view reason, or, for a rule that reads the whole page
    // (UR6, the climax), a reason that quotes the reading on the page in shares of its height.
    for (const h of p.expected.hint.filter((x) => !p.rules.includes(x.rule))) {
      const firstView = `${h.rule} is not ${/^[aeiou]/.test(id) ? "an" : "a"} ${id} rule; it reads the first view of a fixture page that holds only this band`;
      if (h.rule === "UR6") assert.match(h.reason, /\d+% of the page[\s\S]*\d+%/, `${id}: ${h.rule} quotes its reading`);
      else assert.equal(h.reason, firstView, `${id}: ${h.rule}`);
    }
    assert.equal(p.layouts[0].id, "default", `${id}: the default first`);
    assert.equal(p.layouts[0].expected, undefined, `${id} default`);
    for (const l of p.layouts) {
      for (const h of l.expected?.hint ?? []) assert.ok(!["CR7", "CR8"].includes(h.rule), `${id} ${l.id}: ${h.rule}`);
    }
  }
  for (const id of LISTS) for (const r of ["CR9", "CR10", "CR11"]) assert.ok(section(id).rules.includes(r), `${id} carries ${r}`);
});

test("the four sections read only the look tokens: no color, font, radius, shadow or duration literal, and set no look token", () => {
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
    const copy = await catalogOf(id);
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

// --- What each section must say -----------------------------------------------------------------------------------

test("articles and episodes: every date is a <time> with a machine date, and every episode length a <time> with a duration", async () => {
  for (const id of ["articles", "episodes"]) {
    const copy = await catalogOf(id);
    for (const l of section(id).layouts) {
      const times = [...l.html.matchAll(/<time datetime="\{\{([a-z0-9-]+)\}\}">/g)].map((m) => m[1]);
      assert.ok(times.length >= 3, `${id} ${l.id}: dates in <time>`);
      for (const slot of times) {
        const v = String(copy[slot]);
        assert.match(v, /^(\d{4}-\d{2}-\d{2}|PT(\d+H)?\d+M)$/, `${id} ${l.id}: ${slot} is a date or a duration (${v})`);
      }
    }
  }
  for (const l of section("episodes").layouts) {
    for (const [, n] of l.html.matchAll(/\{\{e-(\d)-title\}\}/g)) {
      assert.ok(l.html.includes(`<time datetime="{{e-${n}-duration}}">`), `episodes ${l.id}: episode ${n} gives its length as a duration`);
      assert.ok(l.html.includes(`{{e-${n}-guest}}`), `episodes ${l.id}: episode ${n} names its guest`);
      assert.ok(l.html.includes(`{{e-${n}-number}}`), `episodes ${l.id}: episode ${n} gives its number`);
    }
  }
});

test("articles: every piece says what it argues or is a title in an index, and no layout reads as cards with a picture and a read-more line", async () => {
  const copy = await catalogOf("articles");
  for (const v of Object.values(copy)) assert.doesNotMatch(String(v), /read more/i, "no read-more line");
  const d = section("articles").layouts[0];
  assert.doesNotMatch(d.html, /<img|data-element="image-frame"|data-element="card"/, "the default holds no picture and no card");
  for (const [, n] of d.html.matchAll(/\{\{a(\d+)-title\}\}/g)) {
    assert.ok(d.html.includes(`{{a${n}-argues}}`), `default: piece ${n} says what it argues`);
    assert.ok(d.html.includes(`{{a${n}-minutes}}`), `default: piece ${n} gives its reading time`);
  }
  for (const l of section("articles").layouts) {
    assert.doesNotMatch(l.html, /data-element="card"/, `${l.id}: no card`);
  }
});

test("article: every layout's table of contents points at headings of its own markup, with a quote, a captioned figure and notes or sources", () => {
  for (const l of section("article").layouts) {
    const toc = l.html.match(/<nav data-element="toc"[\s\S]*?<\/nav>/);
    assert.ok(toc, `${l.id}: a table of contents`);
    const targets = [...toc[0].matchAll(/href="#([a-z0-9-]+)"/g)].map((m) => m[1]);
    assert.ok(targets.length >= 4, `${l.id}: four parts or more`);
    for (const t of targets) assert.match(l.html, new RegExp(`<h3[^>]*\\sid="${t}"`), `${l.id}: #${t} is a heading of the layout`);
    assert.match(l.html, /data-element="quote"/, `${l.id}: a pull quote through the quote element`);
    assert.match(l.html, /<figure data-element="image-frame" data-form="caption"/, `${l.id}: a figure with its caption`);
    assert.match(l.html, /class="[a-z-]+__(notes|sources)"/, `${l.id}: notes or sources`);
  }
});

test("portfolio-index: every project in every layout names its client and its year, and no layout zooms a picture on hover", () => {
  for (const l of section("portfolio-index").layouts) {
    const projects = [...new Set([...l.html.matchAll(/\{\{p-(\d)-name\}\}/g)].map((m) => m[1]))];
    assert.ok(projects.length >= 4, `${l.id}: four projects or more`);
    for (const n of projects) {
      assert.ok(l.html.includes(`{{p-${n}-client}}`), `${l.id}: project ${n} names its client`);
      assert.ok(l.html.includes(`{{p-${n}-year}}`), `${l.id}: project ${n} gives its year`);
    }
    assert.doesNotMatch(noComments(l.css), /:hover[^{]*\{[^}]*(transform|scale)\s*:/, `${l.id}: no zoom on hover`);
  }
  const d = section("portfolio-index").layouts[0].html;
  for (const n of [1, 2, 3, 4]) assert.ok(d.includes(`{{p-${n}-changed}}`), `default: project ${n} says what changed`);
});

test("episodes: every play control is a real link or button, and nothing plays by itself", () => {
  for (const l of section("episodes").layouts) {
    assert.doesNotMatch(l.html, /\sautoplay\b/, `${l.id}: no autoplay`);
    const plays = [...l.html.matchAll(/<(a|button)\b[^>]*>(?:(?!<\/\1>)[\s\S])*?\{\{(e-\d-play|play)\}\}/g)];
    assert.ok(plays.length >= 1, `${l.id}: a play control`);
    for (const [tag] of plays) if (tag.startsWith("<a")) assert.match(tag, /\shref="\{\{[a-z0-9-]+\}\}"/, `${l.id}: the play link goes somewhere`);
  }
});

test("a mark hidden from assistive tech carries no role or name of its own, in every layout of the four sections", () => {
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

// One item per line of the markup; a count of items is made by keeping, repeating or dropping those lines.
const ITEM_LINE = /^\s*<(li|tr)\b[^>]*\sclass="[a-z-]+__item"/;
function withItems(html, count) {
  const lines = html.split("\n");
  const items = lines.filter((l) => ITEM_LINE.test(l));
  const first = lines.findIndex((l) => ITEM_LINE.test(l));
  const rest = lines.filter((l) => !ITEM_LINE.test(l));
  const fill = Array.from({ length: count }, (_, i) => items[i % items.length]);
  rest.splice(first, 0, ...fill);
  return rest.join("\n");
}

// A page with one layout of a section alone, as visual-check builds it; with a count, its list holds that many items.
const basePage = pagesIn(dir);
const pageFor = (p, layoutId, { count, ...o } = {}) => basePage(p, layoutId, count === undefined ? o : { ...o, html: withItems(p.layouts.find((x) => x.id === layoutId).html, count) });

// Every element in the first view that holds text or an image, hidden by opacity, visibility or display. A chip's
// box stands under its label, and a closed video player is the browser's own.
const hiddenAtRest = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.querySelector("section[data-piece]");
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.tagName === "IMG";
      if (!own) continue;
      if (el.closest('[data-part="busy"]') || el.closest("video") || el.closest("[hidden]")) continue;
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

// CR9 to CR11: no item, one item and three hundred items, at 1440 and 390, with the script running.
for (const id of LISTS) {
  for (const layoutId of LAYOUTS[id]) {
    test(`${id} ${layoutId}: holds no item, one item and three hundred items at 1440 and 390`, { skip: noBrowser, timeout: 300000 }, async () => {
      const block = section(id).layouts.find((l) => l.id === layoutId).html.match(/\sclass="([a-z-]+)__item"/)[1];
      for (const count of [0, 1, 300]) {
        const url = await pageFor(section(id), layoutId, { count });
        for (const width of [1440, 390]) {
          const { context, page, errors } = await open(url, { width, height: width === 390 ? 844 : 900 });
          const at = `${count} items at ${width}`;
          try {
            assert.deepEqual(errors, [], at);
            assert.ok((await sideways(page)) <= 0, `${at}: nothing runs off the side`);
            const state = await page.evaluate((b) => {
              const shown = (el) => !!el && el.checkVisibility() && el.getBoundingClientRect().height > 0;
              const s = document.querySelector("section[data-piece]").getBoundingClientRect();
              const items = [...document.querySelectorAll(`.${b}__item`)];
              const last = items.at(-1)?.getBoundingClientRect();
              // A table row may run wider than a phone inside its table's own scroll region: then the region must sit
              // inside the band and the row must start inside it.
              const region = items[0]?.closest('[data-part="scroll"]');
              const box = region ? region.getBoundingClientRect() : items[0]?.getBoundingClientRect();
              const first = box && items[0].getBoundingClientRect().left >= box.left - 1 ? box : null;
              return {
                items: items.length,
                empty: shown(document.querySelector(`.${b}__empty`)),
                firstInside: first ? first.left >= s.left - 1 && first.right <= s.right + 1 && first.width > 0 : null,
                lastReachable: last ? last.width > 0 && last.height > 0 : null,
                heading: shown(document.querySelector("section[data-piece] h2")),
                height: s.height,
              };
            }, block);
            assert.equal(state.items, count, at);
            assert.equal(state.heading, true, `${at}: the heading stays`);
            if (count === 0) {
              assert.equal(state.empty, true, `${at}: the empty line shows`);
              assert.ok(state.height < 1600, `${at}: the band closes up (${state.height}px)`);
            } else {
              assert.equal(state.empty, false, `${at}: the empty line stays out`);
              assert.equal(state.firstInside, true, `${at}: the first item sits inside the band`);
              assert.equal(state.lastReachable, true, `${at}: the last item is laid out, so it can be reached`);
            }
            if (count === 1) {
              const w = await page.evaluate((b) => document.querySelector(`.${b}__item`).getBoundingClientRect().width, block);
              assert.ok(w >= Math.min(260, width * 0.6), `${at}: the one item is ${w}px wide`);
            }
          } finally {
            await context.close();
          }
        }
      }
    });
  }
}

// The long read sets its running text at the look's text size or larger, at a measure of 60 to 75 characters (the mean of its full lines), on Swiss,
// Atelier and Brut at 1440.
test("article: the running text of every layout reads 60 to 75 characters a line, never under the text size, at 1440", { skip: noBrowser, timeout: 300000 }, async () => {
  const out = [];
  for (const layoutId of LAYOUTS.article) {
    for (const look of ["Swiss", "Atelier", "Brut"]) {
      const { context, page } = await open(await pageFor(section("article"), layoutId, { look }), { width: 1440 });
      try {
        const r = await page.evaluate(() => {
          const root = document.querySelector("section[data-piece]");
          const base = parseFloat(getComputedStyle(root).fontSize);
          const rows = [];
          // The measure of each paragraph: the mean of the characters on its full lines (the last line runs short by
          // nature and is left out), each letter counted on the line box it sits on.
          for (const p of root.querySelectorAll('[class$="__text"]')) {
            const lines = new Map();
            const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              for (let i = 0; i < node.length; i += 1) {
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                const r = range.getClientRects()[0];
                if (!r) continue;
                const top = Math.round(r.top + r.height / 2);
                const key = [...lines.keys()].find((k) => Math.abs(k - top) < r.height / 2) ?? top;
                lines.set(key, (lines.get(key) ?? 0) + 1);
              }
            }
            const counts = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, n]) => n);
            if (counts.length < 3) continue;
            const full = counts.slice(0, -1);
            rows.push({ cpl: full.reduce((a, b) => a + b, 0) / full.length, size: parseFloat(getComputedStyle(p).fontSize), base });
          }
          return rows;
        });
        assert.ok(r.length >= 3, `${layoutId} ${look}: paragraphs of three lines or more`);
        for (const x of r) {
          if (x.size < x.base) out.push(`${layoutId} ${look}: ${x.size}px under ${x.base}px`);
          if (x.cpl < 60 || x.cpl > 75) out.push(`${layoutId} ${look}: ${x.cpl.toFixed(1)} characters a line`);
        }
      } finally {
        await context.close();
      }
    }
  }
  assert.deepEqual(out, []);
});

test("article: in the default the table of contents stands beside the text from a laptop up and above it on a phone", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const look of ["Swiss", "Brut"]) {
    for (const width of [1440, 390]) {
      const { context, page } = await open(await pageFor(section("article"), "default", { look }), { width, height: width === 390 ? 844 : 900 });
      try {
        const r = await page.evaluate(() => {
          const toc = document.querySelector('[data-element="toc"]').getBoundingClientRect();
          const text = document.querySelector('[class$="__text"]').getBoundingClientRect();
          return { tocRight: toc.right, tocBottom: toc.bottom, tocTop: toc.top, textLeft: text.left, textTop: text.top };
        });
        if (width === 1440) {
          assert.ok(r.tocRight <= r.textLeft, `${look} 1440: beside the text ${JSON.stringify(r)}`);
          assert.ok(r.tocTop <= r.textTop + 1, `${look} 1440: from the top of the text ${JSON.stringify(r)}`);
        } else assert.ok(r.tocBottom <= r.textTop, `${look} 390: above the text ${JSON.stringify(r)}`);
      } finally {
        await context.close();
      }
    }
  }
});

// What changed and the project it belongs to read as one row: the sentence's box ends one column gap before the
// project's name, with no column left empty between them.
test("portfolio-index outcomes: each result runs up to its project, at 1440 and 768 on Atelier and Brut", { skip: noBrowser, timeout: 180000 }, async () => {
  const out = [];
  for (const look of ["Atelier", "Brut"]) {
    const url = await pageFor(section("portfolio-index"), "outcomes", { look });
    for (const width of [1440, 768]) {
      const { context, page } = await open(url, { width, height: width === 768 ? 1024 : 900 });
      try {
        const rows = await page.evaluate(() => {
          const gap = parseFloat(getComputedStyle(document.querySelector(".pfx-out__frame")).columnGap);
          return [...document.querySelectorAll(".pfx-out__project")].map((p) => {
            const said = p.querySelector(".pfx-out__changed").getBoundingClientRect();
            const meta = p.querySelector(".pfx-out__meta").getBoundingClientRect();
            return { apart: Math.round(meta.left - said.right), gap: Math.round(gap) };
          });
        });
        for (const [i, r] of rows.entries()) if (r.apart > r.gap + 1) out.push(`${look} ${width} row ${i + 1}: ${r.apart}px between the sentence and its project, the column gap is ${r.gap}px`);
      } finally {
        await context.close();
      }
    }
  }
  assert.deepEqual(out, []);
});

test("article: with the script the table of contents marks the part being read", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const layoutId of LAYOUTS.article) {
    const { context, page } = await open(await pageFor(section("article"), layoutId), { width: 1440 });
    try {
      const target = await page.evaluate(() => {
        const links = [...document.querySelectorAll('[data-element="toc"] a')];
        const t = links[2].hash.slice(1);
        document.getElementById(t).scrollIntoView({ block: "start" });
        return t;
      });
      await page.waitForFunction((t) => document.querySelector(`[data-element="toc"] a[href="#${t}"]`)?.getAttribute("aria-current") === "location", target, { timeout: 5000 });
    } finally {
      await context.close();
    }
  }
});

// No heading or running text inside the band outranks its h2: none is larger, and none as large is heavier, on
// Atelier and Brut at 1440, 768 and 390. A figure in a data element (an episode number) is the one thing allowed to
// be larger, and must be a number. A button's label is a control and is not ranked against the heading.
test("in every layout no heading or text but a figure outranks the h2 by size or weight, on Atelier and Brut", { skip: noBrowser, timeout: 600000 }, async () => {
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

// The how-it-works, comparison and integrations sections: what each layout is made of and lists (static), the effect
// rows, a render of every layout in a real browser (no console error, nothing hidden at rest in the first view, every
// data-element a loaded element, complete with JavaScript off, nothing running off the side at 1440 and 390), the
// steps in real order with what the person does and gets, the comparison table read as a table at 390 inside its own
// named region, the directory narrowed by its chips with no script, the long fixture copy at 390, and the default of
// each section through check-design on Swiss at 1440.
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
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-how-it-works-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p.layouts.find((l) => l.id === id);
const SECTIONS = ["how-it-works", "comparison", "integrations"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));

const LAYOUTS = {
  "how-it-works": ["default", "timeline", "staircase", "sentence", "route-map"],
  comparison: ["default", "feature-table", "before-after", "two-options"],
  integrations: ["default", "directory", "flow", "spotlight"],
};
const ELEMENTS = {
  "how-it-works": {
    default: ["button"],
    timeline: ["timeline-item", "button"],
    staircase: ["image-frame", "button"],
    sentence: ["button"],
    "route-map": ["image-frame", "button"],
  },
  comparison: {
    default: ["button"],
    "feature-table": ["table", "button"],
    "before-after": ["compare-slider", "definition-list", "button"],
    "two-options": ["button"],
  },
  integrations: {
    default: ["logo-tile", "button", "link"],
    directory: ["filter-chip", "logo-tile", "link"],
    flow: ["logo-tile", "button"],
    spotlight: ["logo-tile", "definition-list", "button", "link"],
  },
};
const HYPOTHESIS = { "how-it-works": "CH15", comparison: "CH16", integrations: "CH17" };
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
    const phone = p.expected.hint.filter((h) => p.rules.includes(h.rule));
    for (const h of phone) {
      assert.equal(h.rule, "TR1", `${id}: ${h.rule} is a rule of the section`);
      assert.deepEqual(h.widths, [390], `${id}: TR1 only at 390`);
      assert.match(h.reason, /^(?=.*350px box)(?=.*characters per line)(?=.*candidate range)/, `${id}: TR1 reason gives the readings`);
    }
    assert.deepEqual(phone.map((h) => h.rule), id === "how-it-works" ? [] : ["TR1"], `${id}: own rules listed`);
    for (const h of p.expected.hint.filter((x) => !phone.includes(x))) {
      // A rhythm hint (UR5, UR6) is scoped to the widths where the band's beat count differs from the map, and says why.
      if (["UR5", "UR6"].includes(h.rule) && h.widths) {
        assert.match(h.reason, /the map is one per page and the band.s beat count changes with width/, `${id}: ${h.rule}`);
        continue;
      }
      assert.equal(h.reason, `${h.rule} is not ${/^[aeiou]/.test(id) ? "an" : "a"} ${id} rule; it reads the first view of a fixture page that holds only this band`, `${id}: ${h.rule}`);
    }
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
      // One main action per layout at most, marked for the measures.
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
      if (/(?:^|-)mark$/.test(slot)) assert.match(String(value), /^data:image\/svg\+xml,/, `${id}: ${slot} is a synthetic SVG`);
      if (/(?:^|-)src$/.test(slot)) {
        assert.match(String(value), /^catalog\/[a-z0-9-]+\.svg$/, `${id}: ${slot} is an SVG file beside the section`);
        assert.match((await readFile(join(p.dir, value), "utf8")).trimStart(), /^<svg[\s>]/, `${id}: ${value} is a synthetic SVG`);
      }
    }
  });
}

// --- how-it-works --------------------------------------------------------------------------------------------

test("how-it-works: every layout holds the four steps in one ordered list, each saying what the person does and what they get", () => {
  for (const l of section("how-it-works").layouts) {
    const lists = l.html.match(/<ol\b/g) ?? [];
    assert.equal(lists.length, 1, `${l.id}: one ordered list`);
    // The sentence writes each doing as a sentence of its own, full stop in the copy (sentence-step-N).
    const doing = (n) => (l.id === "sentence" ? `{{sentence-step-${n}}}` : `{{step-${n}-do}}`);
    for (const n of [1, 2, 3, 4]) {
      assert.ok(l.html.includes(doing(n)), `${l.id}: step ${n} says what the person does`);
      assert.ok(l.html.includes(`{{step-${n}-get}}`), `${l.id}: step ${n} says what they get`);
    }
    const order = [1, 2, 3, 4].map((n) => l.html.indexOf(doing(n)));
    assert.deepEqual([...order].sort((a, b) => a - b), order, `${l.id}: the steps in their real order`);
  }
});

test("how-it-works: the default is not three equal numbered circles", () => {
  const d = section("how-it-works").layouts[0];
  assert.doesNotMatch(d.html, /\{\{step-5-/);
  assert.ok(d.html.includes("{{step-4-do}}"), "four steps");
  assert.doesNotMatch(d.css, /border-radius:\s*50%/);
});

// --- comparison ----------------------------------------------------------------------------------------------

test("comparison: the feature table is a real table with header scope, in a named region a keyboard can reach", () => {
  const t = layout(section("comparison"), "feature-table").html;
  assert.match(t, /<table>/);
  assert.match(t, /<caption[^>]*>/);
  assert.ok((t.match(/<th scope="col"/g) ?? []).length >= 4, "column heads");
  assert.ok((t.match(/<th scope="row"/g) ?? []).length >= 5, "row heads");
  assert.match(t, /data-part="scroll" role="region" aria-labelledby="[^"]+" tabindex="0"/);
});

test("comparison: every layout names a real cost of the brand's own option, and the default is not a column of checks against crosses", () => {
  const p = section("comparison");
  for (const l of p.layouts) assert.ok(/\{\{[a-z0-9-]*cost[a-z0-9-]*\}\}/.test(l.html), `${l.id} names a cost of the brand's own option`);
  const d = p.layouts[0];
  assert.doesNotMatch(d.html, /<svg/);
  assert.doesNotMatch(d.html, /[✓✔✗✘]/);
});

// --- integrations --------------------------------------------------------------------------------------------

test("integrations: every partner is an invented name with a synthetic mark and says what it does in a line", async () => {
  const p = section("integrations");
  const copy = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
  for (let n = 1; n <= 8; n += 1) {
    assert.ok(copy[`partner-${n}`], `partner ${n} has a name`);
    assert.match(copy[`partner-${n}-mark`], /^data:image\/svg\+xml,/, `partner ${n} mark`);
    assert.ok(copy[`partner-${n}-does`]?.length > 20, `partner ${n} says what it does`);
  }
  for (const l of p.layouts) {
    for (const [, n] of l.html.matchAll(/\{\{partner-(\d)\}\}/g)) assert.ok(l.html.includes(`{{partner-${n}-mark}}`) || l.id === "spotlight", `${l.id}: partner ${n} carries its mark`);
  }
  assert.match(layout(p, "directory").html, /data-element="filter-chip"/);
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

// Every element in the first view that holds text or an image, hidden by opacity, visibility or display.
const hiddenAtRest = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.querySelector("section[data-piece]");
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.tagName === "IMG";
      if (!own) continue;
      if (el.closest('[data-part="busy"]') || el.closest("dialog:not([open])") || el.closest("[popover]:not(:popover-open)")) continue;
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

test("how-it-works: in every layout the steps are read in order, the first step first on the screen too", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const layoutId of LAYOUTS["how-it-works"]) {
    for (const width of [1440, 390]) {
      const { context, page } = await open(await pageFor(section("how-it-works"), layoutId), { width, height: width === 390 ? 844 : 900 });
      try {
        const steps = await page.evaluate(() => [...document.querySelectorAll("section[data-piece] ol > li")].map((li) => li.getClientRects()[0]).map((r) => ({ top: Math.round(r.top), left: Math.round(r.left) })));
        assert.equal(steps.length, 4, `${layoutId} at ${width}: four steps`);
        for (let i = 1; i < steps.length; i += 1) {
          const before = steps[i - 1];
          const now = steps[i];
          assert.ok(now.top > before.top || (now.top >= before.top - 2 && now.left > before.left), `${layoutId} at ${width}: step ${i + 1} reads after step ${i}`);
        }
      } finally {
        await context.close();
      }
    }
  }
});

test("comparison feature table: at 390 with the long copy the table is wider than its region and scrolls inside it, the page never sideways, and the keyboard reaches the region", { skip: noBrowser, timeout: 120000 }, async () => {
  const p = section("comparison");
  const tmp = await mkdtemp(join(dir, "comparison-table-"));
  await cp(p.dir, tmp, { recursive: true });
  const catalog = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
  await writeFile(join(tmp, "catalog.yaml"), YAML.stringify({ ...catalog, ...longCopy["comparison-layouts"].en }));
  const url = await pageFor({ ...p, dir: tmp }, "feature-table");
  for (const js of [true, false]) {
    const { context, page } = await open(url, { width: 390, height: 844, js });
    try {
      assert.ok((await sideways(page)) <= 0, `no sideways page scroll with js ${js}`);
      // The band itself is a named region too; the one asked for is the box around the table, inside the band.
      const region = page.locator("section[data-piece] [role='region']").filter({ has: page.locator("table") });
      assert.equal(await region.count(), 1, "one named region around the table");
      assert.match(await page.locator(`#${await region.getAttribute("aria-labelledby")}`).innerText(), /\w/, "the region is named by the caption");
      // With the long copy at 390 the table is wider than its region, so the region scrolls it and the page stays put.
      const box = await region.evaluate((r) => {
        const table = r.querySelector("table").getBoundingClientRect().width;
        r.scrollLeft = 80;
        return { table, outer: r.clientWidth, moved: r.scrollLeft, page: window.scrollX, tab: r.tabIndex };
      });
      assert.ok(box.table > box.outer, `the table (${box.table}px) is wider than its region (${box.outer}px) at 390`);
      assert.ok(box.moved > 0, "the region scrolls the table sideways");
      assert.equal(box.page, 0, "the page itself does not move");
      assert.equal(box.tab, 0, "the region is a tab stop");
      const heads = await page.locator("table th[scope]").count();
      assert.ok(heads >= 9, "column and row heads");
    } finally {
      await context.close();
    }
  }
});

// No heading, total or other text inside the band outranks its h2: none is larger, and none as large is heavier, on
// Atelier and Brut at 1440, 768 and 390. Pseudo-element text (the step numbers) counts too.
test("in every layout nothing inside the band outranks its h2 by size or weight, on Atelier and Brut", { skip: noBrowser, timeout: 300000 }, async () => {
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
              const beats = (m) => m.size > top.size + 0.5 || (m.size >= top.size - 0.5 && m.weight > top.weight);
              for (const el of root.querySelectorAll("*")) {
                if (el === h2 || h2.contains(el) || el.closest('[data-element="button"]') || !el.checkVisibility()) continue;
                const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
                if (own) {
                  const m = read(getComputedStyle(el));
                  if (beats(m)) over.push(`${el.tagName.toLowerCase()}.${el.className} ${m.size}px/${m.weight}: ${el.textContent.trim().slice(0, 30)}`);
                }
                for (const pseudo of ["::before", "::after"]) {
                  const cs = getComputedStyle(el, pseudo);
                  if (!/^(counter|")/.test(cs.content) || cs.content === '""' || cs.display === "none") continue;
                  const m = read(cs);
                  if (beats(m)) over.push(`${el.tagName.toLowerCase()}.${el.className}${pseudo} ${m.size}px/${m.weight}`);
                }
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

test("integrations directory: with no script, unticking a chip hides that kind and the rest stay", { skip: noBrowser, timeout: 120000 }, async () => {
  const { context, page } = await open(await pageFor(section("integrations"), "directory"), { width: 1440, js: false });
  try {
    const shown = () => page.evaluate(() => [...document.querySelectorAll("section[data-piece] li[data-kind]")].filter((li) => li.checkVisibility()).map((li) => li.dataset.kind));
    const all = await shown();
    assert.equal(all.length, 8, "every integration at first");
    await page.locator('[data-element="filter-chip"] [data-part="chip"]').first().click();
    const after = await shown();
    assert.ok(after.length > 0 && after.length < 8, "some hidden, some left");
    assert.ok(!after.includes("1"), "the first kind is hidden");
  } finally {
    await context.close();
  }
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

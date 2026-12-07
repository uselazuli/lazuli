// The services, catalog and product-detail sections: what each layout is made of and lists (static), the effect
// rows, every service with what it gives, how long it takes and its price from which, every menu with its marks
// keyed in words, every product with its price, a property and its stock in text, every product page with one
// action, labelled choices, what is in the box, delivery and returns and a rating that says where it comes from, the
// Portuguese copy in reais with a decimal comma, a render of every layout in a real browser (no console error,
// nothing hidden at rest in the first view, every data-element a loaded element, complete with JavaScript off,
// nothing running off the side at 1440 and 390), every catalog layout with no item, one item and three hundred
// items, prices that stand in a column set in tabular figures, the long fixture copy at 390, the default of each
// section through check-design on Swiss at 1440.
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
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-services-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const SECTIONS = ["services", "catalog", "product-detail"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const fixtureCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
const catalogCopy = {};
for (const id of SECTIONS) {
  const p = section(id);
  if (p) catalogCopy[id] = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
}

const LAYOUTS = {
  services: ["default", "by-need", "along-the-way", "side-by-side", "one-up-front"],
  catalog: ["default", "card", "by-size", "shelf", "list"],
  "product-detail": ["default", "story", "spec-sheet", "compact"],
};
const ELEMENTS = {
  services: {
    default: ["price", "button", "link"],
    "by-need": ["definition-list", "price", "button", "link"],
    "along-the-way": ["price", "button"],
    "side-by-side": ["table", "button"],
    "one-up-front": ["image-frame", "price", "button"],
  },
  catalog: {
    default: ["price", "link"],
    card: ["price", "link"],
    "by-size": ["table"],
    shelf: ["image-frame", "price", "pagination"],
    list: ["table", "pagination"],
  },
  "product-detail": {
    default: ["image-frame", "price", "link", "radio-group", "select", "number-field", "button", "definition-list"],
    story: ["price", "link", "image-frame", "definition-list", "segmented", "select", "number-field", "button"],
    "spec-sheet": ["link", "image-frame", "definition-list", "choice-cards", "select", "number-field", "button"],
    compact: ["image-frame", "price", "link", "select", "number-field", "button"],
  },
};
const HYPOTHESIS = { services: "CH31", catalog: "CH32", "product-detail": "CH33" };
const MENUS = ["default", "card", "by-size"];
const PRODUCTS = ["shelf", "list"];
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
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
      // The catalog holds no action by design: its main action search hints are its own, with that cause and the reading.
      if (id === "catalog" && ["PA11", "RV9"].includes(h.rule)) {
        assert.match(h.reason, /^(?=.*a menu or a list is read, not acted on)(?=.*its header or another band)(?=.*No main action was detected in the first view)/, `${id}: ${h.rule}`);
        assert.equal(h.widths, undefined, `${id}: ${h.rule} covers every width`);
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
      const selectors = noComments(l.css).replace(/@[a-z-]+[^{]*\{/g, "").match(/[^{}]+(?=\{)/g) ?? [];
      for (const s of selectors.flatMap(splitSelectors).map((x) => x.trim()).filter(Boolean)) {
        assert.ok(s.includes(`[data-layout="${l.id}"]`), `${id} ${l.id}: the selector ${s} is not scoped to the layout`);
      }
    }
  });

  test(`every slot of every ${id} layout has catalog copy, and every picture is a synthetic SVG`, async () => {
    const p = section(id);
    const copy = catalogCopy[id];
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

// --- services -----------------------------------------------------------------------------------------------------

test("services: every layout gives each of the five services its name, what it gives, how long it takes and its price from which with its unit", () => {
  const out = [];
  for (const l of section("services").layouts) {
    for (const n of [1, 2, 3, 4, 5]) {
      for (const part of ["name", "gets", "time", "from", "amount", "unit"]) {
        if (!l.html.includes(`{{service-${n}-${part}}}`)) out.push(`${l.id}: service ${n} has no ${part}`);
      }
    }
    assert.ok((l.html.match(/\{\{currency\}\}/g) ?? []).length >= 5, `${l.id}: every price shows its currency`);
  }
  assert.deepEqual(out, []);
});

test("services: the default is a price list, never a grid of cards with an icon, a title and a blurb, and the layouts hold a list by need and a list along the work", () => {
  const p = section("services");
  const d = p.layouts[0];
  assert.match(d.html, /<ol\b/, "the default is one list read in order");
  assert.doesNotMatch(d.html, /<svg\b|data-element="icon"/, "no icon on a service");
  assert.ok(p.layouts.some((l) => /\{\{need-1\}\}/.test(l.html)), "a layout by need");
  assert.ok(p.layouts.some((l) => /\{\{step-1-[a-z]+\}\}/.test(l.html) && /\{\{service-1-name\}\}/.test(l.html)), "a layout along the work");
  for (const n of [1, 2, 3, 4, 5]) assert.match(catalogCopy.services[`service-${n}-from`], /\w/, `service ${n} says the price is where it starts`);
});

// --- catalog ------------------------------------------------------------------------------------------------------

test("catalog: every menu layout keys its marks in words, and every dish or drink carries its marks slot", () => {
  const copy = catalogCopy.catalog;
  for (const id of MENUS) {
    const l = section("catalog").layouts.find((x) => x.id === id);
    assert.ok(l.html.includes("{{key-label}}"), `${id}: the key has a label`);
    for (const n of [1, 2, 3]) {
      assert.ok(l.html.includes(`{{mark-${n}}}`) && l.html.includes(`{{mark-${n}-says}}`), `${id}: mark ${n} says what it means`);
      assert.match(copy[`mark-${n}-says`], /^[a-z ]{4,}$/, `mark ${n} is a word`);
    }
    for (const [, item] of l.html.matchAll(/\{\{((?:dish|drink)-\d+)-name\}\}/g)) assert.ok(l.html.includes(`{{${item}-marks}}`), `${id}: ${item} has its marks`);
  }
});

test("catalog: every product layout gives each coffee its name, price, roast and stock in words", () => {
  const copy = catalogCopy.catalog;
  for (const id of PRODUCTS) {
    const l = section("catalog").layouts.find((x) => x.id === id);
    for (const n of [1, 2, 3, 4, 5, 6]) {
      // The roast is said in a sentence on the shelf and as one word in the list's sortable column.
      for (const part of ["name", "price", "roast", "stock"]) assert.match(l.html, new RegExp(`\\{\\{product-${n}-${part}(?:-word)?\\}\\}`), `${id}: product ${n} has no ${part}`);
      assert.match(copy[`product-${n}-stock`], /[a-z]{3,} /i, `product ${n}: stock in words`);
    }
  }
  assert.ok(Object.keys(copy).some((k) => /^product-\d-stock-state$/.test(k) && copy[k] === "out"), "one coffee is sold out");
});

test("a column head that claims a sort order holds its rows in that order, in every layout of the three sections", () => {
  const strip = (h) => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  let claims = 0;
  for (const id of SECTIONS) {
    for (const l of section(id).layouts) {
      const html = l.html.replace(/\{\{([a-z0-9-]+)\}\}/g, (m, slot) => String(catalogCopy[id][slot] ?? m));
      for (const [table] of html.matchAll(/<table\b[\s\S]*?<\/table>/g)) {
        const heads = [...(/<thead\b[\s\S]*?<\/thead>/.exec(table)?.[0] ?? "").matchAll(/<th\b([^>]*)>/g)].map((m) => m[1]);
        const rows = [...(/<tbody\b[\s\S]*?<\/tbody>/.exec(table)?.[0] ?? "").matchAll(/<tr\b[\s\S]*?<\/tr>/g)].map(([row]) =>
          [...row.matchAll(/<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/g)].map((c) => /data-value="([^"]*)"/.exec(c[2])?.[1] ?? strip(c[3])),
        );
        heads.forEach((attrs, col) => {
          const order = /aria-sort="(ascending|descending)"/.exec(attrs)?.[1];
          if (!order) return;
          claims += 1;
          const number = /data-type="number"/.test(attrs);
          const values = rows.map((r) => r[col]);
          const cmp = (a, b) => (number ? parseFloat(a) - parseFloat(b) : a.localeCompare(b, "en"));
          const sorted = [...values].sort((a, b) => (order === "ascending" ? cmp(a, b) : cmp(b, a)));
          assert.deepEqual(values, sorted, `${id} ${l.id}: column ${col + 1} claims ${order}`);
        });
      }
    }
  }
  assert.ok(claims > 0, "no column head claims a sort order");
});

test("catalog: every layout says so when a list is empty", () => {
  for (const l of section("catalog").layouts) assert.match(l.html, /class="[a-z-]+__empty">\{\{empty-[a-z]+\}\}</, l.id);
});

// --- product-detail -----------------------------------------------------------------------------------------------

test("product-detail: every layout holds one action, the name, a price, what is in the box, delivery, returns and a rating with its source", () => {
  for (const l of section("product-detail").layouts) {
    assert.equal((l.html.match(/data-primary/g) ?? []).length, 1, `${l.id}: one primary action`);
    assert.equal((l.html.match(/type="submit"/g) ?? []).length, 1, `${l.id}: one submit`);
    for (const slot of ["name", "included-1", "included-4", "delivery", "returns", "rating", "rating-source"]) assert.ok(l.html.includes(`{{${slot}}}`), `${l.id}: ${slot}`);
    assert.ok(/\{\{amount\}\}|\{\{size-1-amount\}\}/.test(l.html), `${l.id}: a price`);
  }
  assert.match(catalogCopy["product-detail"].rating, /\d+(?:\.\d)? out of 5 by \d+ /, "the rating gives its count");
  assert.ok(catalogCopy["product-detail"]["rating-source"].length > 20, "the rating says where it comes from");
});

test("product-detail: every field of every layout has a label tied to it, and every group a legend", () => {
  const out = [];
  for (const l of section("product-detail").layouts) {
    for (const [, fieldId] of l.html.matchAll(/<(?:input|select)\b[^>]*\bid="([a-z0-9-]+)"/g)) {
      if (!new RegExp(`<label\\b[^>]*for="${fieldId}"`).test(l.html) && !new RegExp(`<label\\b[^>]*>\\s*<input\\b[^>]*id="${fieldId}"`).test(l.html)) out.push(`${l.id}: ${fieldId} has no label`);
    }
    for (const [fieldset] of l.html.matchAll(/<fieldset\b[\s\S]*?<\/fieldset>/g)) if (!/<legend\b/.test(fieldset)) out.push(`${l.id}: a group with no legend`);
    // An input with no id must sit inside the label that names it (a radio in its option or its card).
    const outsideLabels = l.html.replace(/<label\b[^>]*>[\s\S]*?<\/label>/g, "");
    for (const [tag] of outsideLabels.matchAll(/<input\b[^>]*>/g)) if (!/\bid="/.test(tag) && !/type="hidden"/.test(tag)) out.push(`${l.id}: ${tag.slice(0, 60)}`);
  }
  assert.deepEqual(out, []);
});

// Fake urgency in English and Portuguese, and a struck-out price: drawn through (s, del, strike, line-through) or
// said as what it was before ("was £", "era R$", "de R$ 89 por").
const URGENCY = /\bhurry\b|only \d+ left|\bends in\b|countdown|limited time|last chance|selling fast|\bnow or never\b|\d+:\d\d:\d\d|\bcorra\b|só restam|últimas unidades|tempo limitado|termina em|última chance|acaba em|agora ou nunca/i;
const STRIKE = /<(?:s|del|strike)\b|\bwas\s*(?:£|\$|€|R\$)\s*\d|\bera\s*R\$\s*\d|\bde\s*R\$\s*[\d.,]+\s*por\b|line-through/i;

test("the urgency and struck-out price scans catch what they name", () => {
  for (const t of ["Hurry, only 2 left", "Corra, só restam 3", "Últimas unidades", "Oferta por tempo limitado"]) assert.match(t, URGENCY, t);
  for (const t of ["<s>£80</s> £68", "<del>R$ 499</del>", "was £80, now £68", "Era R$ 499,00", "de R$ 499,00 por R$ 389,00", "text-decoration: line-through"]) assert.match(t, STRIKE, t);
  for (const t of ["From £68 with VAT", "R$ 389,00 com impostos", "Send it back within 30 days"]) assert.doesNotMatch(t, STRIKE, t);
});

test("product-detail: no fake urgency, no countdown, no timer and no struck-out price in any layout or its copy, in English and Portuguese", () => {
  for (const l of section("product-detail").layouts) {
    // The comment at the top of each file may name what the layout leaves out; the markup is what the buyer reads.
    const markup = l.html.replace(/<!--[\s\S]*?-->/g, "");
    assert.doesNotMatch(markup, URGENCY, l.id);
    assert.doesNotMatch(markup, STRIKE, l.id);
    assert.doesNotMatch(noComments(l.css), STRIKE, `${l.id} css`);
    assert.doesNotMatch(markup, /<time\b|setInterval|data-element="countdown"/, l.id);
  }
  const copies = [
    ["catalog", catalogCopy["product-detail"]],
    ["en", fixtureCopy["product-detail"].en],
    ["pt-BR", fixtureCopy["product-detail"]["pt-BR"]],
    ["long en", fixtureCopy["product-detail-layouts"].en],
  ];
  for (const [lang, copy] of copies) {
    assert.ok(copy && Object.keys(copy).length > 0, `${lang} copy`);
    for (const [slot, value] of Object.entries(copy)) {
      assert.doesNotMatch(String(value), URGENCY, `${lang} ${slot}`);
      assert.doesNotMatch(String(value), STRIKE, `${lang} ${slot}`);
    }
  }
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

// --- The fixture copy ---------------------------------------------------------------------------------------------

test("the fixture copy: English prices in pounds, Portuguese in reais with a decimal comma, and the Portuguese longer", () => {
  for (const id of SECTIONS) {
    const c = fixtureCopy[id];
    assert.ok(c?.en && c["pt-BR"], `copy.yaml has ${id} in both languages`);
    assert.equal(c.en.currency, "£", `${id} en`);
    assert.equal(c["pt-BR"].currency, "R$", `${id} pt-BR`);
    for (const [slot, value] of Object.entries(c["pt-BR"])) {
      if (/(?:amount|price|small|large|kilo)$/.test(slot)) assert.match(String(value), /^\d{1,3}(?:\.\d{3})*(?:,\d{2})?$/, `${id} pt-BR ${slot}: ${value}`);
    }
    const words = (o) => Object.values(o).join(" ").length;
    assert.ok(words(c["pt-BR"]) > words(c.en) * 1.15, `${id}: the Portuguese runs longer`);
    for (const lang of ["en", "pt-BR"]) {
      for (const [slot, value] of Object.entries(c[lang])) assert.doesNotMatch(String(value), /\u2014/, `${id} ${lang} ${slot}: no em dash`);
    }
  }
});

// --- In a browser -------------------------------------------------------------------------------------------------

// A page with one layout of a section alone, as visual-check builds it; `html` swaps the layout's markup.
const pageFor = pagesIn(dir);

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
      // An empty-list line waits for its list to empty; a select's options live in its closed list.
      if (el.closest('[class$="__empty"]') || el.closest("option")) continue;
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

// CR9 to CR11: every list of a catalog layout set to no item, one item and three hundred items (one item per line:
// the lines that open a list item or a body row), cycling through the items of the catalog.
const ITEM_LINE = /^\s*(<li class="cat|<tr><th scope="row")/;
function withItems(html, count) {
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length) out.push(...Array.from({ length: count }, (_, i) => run[i % run.length]));
    run = [];
  };
  for (const line of html.split("\n")) {
    if (ITEM_LINE.test(line)) run.push(line);
    else {
      flush();
      out.push(line);
    }
  }
  flush();
  return out.join("\n");
}

for (const layoutId of LAYOUTS.catalog) {
  test(`catalog ${layoutId}: holds no item, one item and three hundred items at 1440 and 390`, { skip: noBrowser, timeout: 300000 }, async () => {
    const p = section("catalog");
    const l = p.layouts.find((x) => x.id === layoutId);
    for (const count of [0, 1, 300]) {
      const url = await pageFor(p, layoutId, { html: withItems(l.html, count) });
      for (const width of [1440, 390]) {
        const { context, page, errors } = await open(url, { width, height: width === 390 ? 844 : 900 });
        const at = `${layoutId}, ${count} items at ${width}`;
        try {
          assert.deepEqual(errors, [], at);
          assert.ok((await sideways(page)) <= 0, `${at}: nothing runs off the side`);
          const state = await page.evaluate(() => {
            const shown = (el) => !!el && el.checkVisibility() && el.getBoundingClientRect().height > 0;
            const root = document.querySelector("section[data-piece]");
            const items = [...root.querySelectorAll("ul > li[class], tbody > tr")];
            const empties = [...root.querySelectorAll('[class$="__empty"]')];
            const last = items.at(-1);
            return {
              items: items.length,
              lists: empties.length,
              emptyShown: empties.filter(shown).length,
              lastReachable: last ? last.getBoundingClientRect().width > 0 && last.getBoundingClientRect().height > 0 : null,
              title: shown(root.querySelector("h2")),
            };
          });
          assert.equal(state.title, true, `${at}: the heading stays`);
          assert.ok(state.lists >= 1, `${at}: an empty line is in the markup`);
          if (count === 0) {
            assert.equal(state.items, 0, at);
            assert.equal(state.emptyShown, state.lists, `${at}: every empty list says so`);
          } else {
            assert.equal(state.items, count * state.lists, at);
            assert.equal(state.emptyShown, 0, `${at}: no empty line beside items`);
            assert.equal(state.lastReachable, true, `${at}: the last item has room`);
          }
        } finally {
          await context.close();
        }
      }
    }
  });
}

// On a tablet the product's pictures and the buying column halve the band under the rating; the buying column is the
// longer, so scrolled to its middle the pictures still stand in view beside it. The rule under the rating runs the
// band while its words keep to the measure.
test("product-detail at 768: the pictures stay in view beside the longer buying column, and the rating rule runs the band, on Swiss and Brut", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const look of ["Swiss", "Brut"]) {
    const { context, page } = await open(await pageFor(section("product-detail"), "default", { look }), { width: 768, height: 600 });
    try {
      const r = await page.evaluate(() => {
        const q = (s) => document.querySelector(`section[data-piece] ${s}`);
        const pictures = q(".pd__pictures");
        const decide = q(".pd__decide");
        const rating = q(".pd__rating");
        const d = decide.getBoundingClientRect();
        const p = pictures.getBoundingClientRect();
        scrollTo(0, scrollY + d.top + (d.height - p.height) / 2);
        let grid = rating.parentElement;
        while (getComputedStyle(grid).display === "contents") grid = grid.parentElement;
        const g = getComputedStyle(grid);
        return {
          longer: d.height - p.height,
          past: -decide.getBoundingClientRect().top,
          top: pictures.getBoundingClientRect().top,
          rule: parseFloat(getComputedStyle(rating).borderBlockEndWidth),
          ruleWidth: rating.getBoundingClientRect().width,
          band: grid.clientWidth - parseFloat(g.paddingInlineStart) - parseFloat(g.paddingInlineEnd),
        };
      });
      assert.ok(r.longer > 0, `${look}: the buying column is the longer (${r.longer}px)`);
      assert.ok(r.past > 0, `${look}: scrolled past the top of the buying column (${r.past}px)`);
      assert.ok(r.top >= 0, `${look}: the pictures stand in view, their top at ${r.top}px`);
      assert.ok(r.rule > 0, `${look}: the rating has its rule`);
      assert.ok(Math.abs(r.ruleWidth - r.band) <= 1, `${look}: the rating rule is ${r.ruleWidth}px in a band of ${r.band}px`);
    } finally {
      await context.close();
    }
  }
});

// Prices that stand in a column line up: lining tabular figures, whatever the look's own numerals.
test("catalog and services: the prices that stand in a column are set in lining tabular figures on Atelier", { skip: noBrowser, timeout: 120000 }, async () => {
  const cases = [
    ["catalog", "default", '[data-element="price"] [data-part="amount"]'],
    ["catalog", "card", '[data-element="price"] [data-part="amount"]'],
    ["catalog", "by-size", "tbody td[data-type=\"number\"]"],
    ["catalog", "list", "tbody td[data-type=\"number\"]"],
    ["services", "default", '[data-element="price"] [data-part="amount"]'],
    ["services", "side-by-side", "tbody td[data-type=\"number\"]"],
  ];
  for (const [id, layoutId, sel] of cases) {
    const { context, page } = await open(await pageFor(section(id), layoutId, { look: "Atelier" }), { width: 1440 });
    try {
      const figures = await page.evaluate((s) => [...document.querySelectorAll(`section[data-piece] ${s}`)].filter((e) => /\d/.test(e.textContent)).map((e) => getComputedStyle(e).fontVariantNumeric), sel);
      assert.ok(figures.length >= 3, `${id} ${layoutId}: figures found`);
      for (const f of figures) assert.match(f, /(?=.*lining-nums)(?=.*tabular-nums)/, `${id} ${layoutId}: ${f}`);
    } finally {
      await context.close();
    }
  }
});

// No heading or running text inside the band outranks its h2: none is larger, and none as large is heavier, on
// Atelier and Brut at 1440, 768 and 390. A price figure is the one thing allowed to be larger: it is the datum the
// visitor came for and the heading says what it is the price of. A button's label is a control and is not ranked.
test("in every layout no heading or text but a price figure outranks the h2 by size or weight, on Atelier and Brut", { skip: noBrowser, timeout: 400000 }, async () => {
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
                if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
                if (el.closest('[data-element="price"]') && /^\D?[\d.,]+$/.test(el.textContent.trim())) continue;
                if (el.closest('[data-element="price"] [data-part="currency"]')) continue;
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

for (const id of SECTIONS) {
  test(`${id}: every layout holds the long fixture copy at 390 with nothing running off the side`, { skip: noBrowser, timeout: 180000 }, async () => {
    const p = section(id);
    const long = fixtureCopy[`${id}-layouts`]?.en;
    assert.ok(long && Object.keys(long).length > 0, `copy.yaml has ${id}-layouts`);
    const tmp = await mkdtemp(join(dir, `${id}-long-`));
    await cp(p.dir, tmp, { recursive: true });
    await writeFile(join(tmp, "catalog.yaml"), YAML.stringify({ ...catalogCopy[id], ...long }));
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

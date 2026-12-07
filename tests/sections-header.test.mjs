// The header, footer and announcement sections: what each layout is made of and lists (static), the effect rows,
// a render of every layout in a real browser (no console error, nothing hidden at rest in the first view, every
// data-element a loaded element, complete with JavaScript off, nothing running off the side at 1440 and 390), the
// header on a phone (the menu opens, keeps focus inside and gives it back; with no script the destinations stay on
// the page), the announcement's dismissal (a real button from the top banner's script, none with no script), the
// long fixture copy at 390, and the default of each section through check-design on Swiss at 1440.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { KIT_COMPONENTS_DIR, colorLiterals, fontNames, lookTokenDeclarations, rawLiterals, withDeps } from "../src/components/load.mjs";
import { copyFonts, loadItems } from "../scripts/look-pages.mjs";
import { noBrowser } from "./helpers/browser.mjs";
import { dataElements, defaultOnSwiss, open, pagesIn } from "./helpers/sections.mjs";

const FIX = fileURLToPath(new URL("./fixtures/components/", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-header-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p.layouts.find((l) => l.id === id);
const SECTIONS = ["header", "footer", "announcement"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));

const LAYOUTS = {
  header: ["default", "bar", "masthead", "mega-menu", "floating-pill", "search-first", "menu-only", "breadcrumb"],
  footer: ["default", "wordmark", "link-columns", "single-line", "sign-up", "sitemap"],
  announcement: ["default", "top-line", "band"],
};
const ELEMENTS = {
  header: {
    default: ["skip-link", "link", "button", "mobile-menu"],
    bar: ["skip-link", "navbar", "mobile-menu"],
    masthead: ["skip-link", "navbar", "mobile-menu"],
    "mega-menu": ["skip-link", "navbar", "mobile-menu"],
    "floating-pill": ["skip-link", "navbar", "mobile-menu"],
    "search-first": ["skip-link", "search-field", "link", "button", "mobile-menu"],
    "menu-only": ["skip-link", "button", "mobile-menu"],
    breadcrumb: ["skip-link", "breadcrumb", "mobile-menu"],
  },
  footer: {
    default: ["link", "back-to-top"],
    wordmark: ["link", "back-to-top"],
    "link-columns": ["link", "back-to-top"],
    "single-line": ["link", "back-to-top"],
    "sign-up": ["text-field", "button", "link", "back-to-top"],
    sitemap: ["link", "back-to-top"],
  },
  announcement: { default: ["link"], "top-line": ["top-banner"], band: ["top-banner"] },
};
const HYPOTHESIS = { header: "CH7", footer: "CH8", announcement: "CH9" };
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
// Selectors split on the commas between them, not the commas inside :is() or :not().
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
    assert.equal(p.hypothesis, HYPOTHESIS[id]);
    assert.match(rows, new RegExp(`^\\| ${HYPOTHESIS[id]} \\| ${id}: `, "m"), `${id} row`);
    // The only hints listed are readings of a fixture page that holds this band alone, none of a rule of the section.
    assert.deepEqual(p.expected.fail, [], `${id} expected fail`);
    for (const h of p.expected.hint) {
      assert.ok(!p.rules.includes(h.rule), `${id}: ${h.rule} is a rule of the section`);
      assert.equal(h.reason, `${h.rule} is not ${/^[aeiou]/.test(id) ? "an" : "a"} ${id} rule; it reads the first view of a fixture page that holds only this band`, `${id}: ${h.rule}`);
    }
    assert.equal(p.layouts[0].expected, undefined, `${id} default`);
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
      if (l.id === "default") continue;
      assert.match(l.html.trim(), new RegExp(`^<!--[\\s\\S]*?-->\\s*<section data-piece="${id}" data-layout="${l.id}"`), `${id} ${l.id} markup root`);
      // Layout CSS is scoped to its own layout, so every layout can sit on one catalog page.
      const selectors = noComments(l.css).replace(/@[a-z-]+[^{]*\{/g, "").match(/[^{}]+(?=\{)/g) ?? [];
      for (const s of selectors.flatMap(splitSelectors).map((x) => x.trim()).filter(Boolean)) {
        assert.ok(s.includes(`[data-layout="${l.id}"]`), `${id} ${l.id}: the selector ${s} is not scoped to the layout`);
      }
    }
  });

  test(`every slot of every ${id} layout has catalog copy`, async () => {
    const p = section(id);
    const copy = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
    for (const l of p.layouts) {
      for (const [, slot] of l.html.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) assert.ok(copy[slot] !== undefined, `${id} ${l.id}: catalog.yaml has no ${slot}`);
    }
  });
}

test("every header layout opens with the skip link and holds the mobile menu; the floating pill is never the default", () => {
  const p = section("header");
  for (const l of p.layouts) {
    const body = l.html.replace(/<!--[\s\S]*?-->/g, "").trim().replace(/^<section\b[^>]*>\s*/, "");
    assert.match(body, /^<a data-element="skip-link"/, `${l.id}: the skip link comes first`);
    assert.ok(dataElements(l.html).includes("mobile-menu"), `${l.id} holds the mobile menu`);
  }
  assert.doesNotMatch(p.layouts[0].html, /data-form="floating-pill"/);
  assert.match(layout(p, "floating-pill").html, /data-element="navbar" data-form="floating-pill"/);
});

test("the footer has a big wordmark layout set in real text, and the default is not a row of equal link columns", () => {
  const p = section("footer");
  const mark = layout(p, "wordmark");
  assert.match(mark.html, /<p class="footer-mark__word"><a href="\{\{home-href\}\}">\{\{brand\}\}<\/a><\/p>/);
  assert.doesNotMatch(mark.html, /<img/);
  assert.doesNotMatch(mark.html.match(/<p class="footer-mark__word">[\s\S]*?<\/p>/)[0], /<svg/);
  assert.match(mark.css, /font-size: \d+cqi;/);
  for (const text of [p.layouts[0].html, p.layouts[0].css]) assert.doesNotMatch(text, /repeat\(4,|repeat\(auto-fit/);
  for (const l of p.layouts) assert.match(l.html, /\{\{legal\}\}/, `${l.id} has the legal line`);
});

test("every footer layout carries the ways to reach a person: a phone link and an email link", () => {
  for (const l of section("footer").layouts) {
    assert.match(l.html, /href="\{\{phone-href\}\}"[^>]*>\{\{phone\}\}<\/a>/, `${l.id} phone`);
    assert.match(l.html, /href="\{\{email-href\}\}"[^>]*>\{\{email\}\}<\/a>/, `${l.id} email`);
  }
});

test("the announcement band has its own link, not the pier map of the notice", () => {
  const band = layout(section("announcement"), "band");
  assert.ok(!band.html.includes("{{link}}") && !band.html.includes("{{href}}"));
  assert.ok(band.html.includes('<a href="{{band-href}}">{{band-link}}</a>'));
});

test("the six 1.1 sections are one exported list, read by the fixture builder and the tests", async () => {
  const { SECTIONS_1_1 } = await import("../src/commands/add.mjs");
  assert.deepEqual([...SECTIONS_1_1].sort(), ["cta", "gallery", "hero", "offer", "proof", "testimonial"]);
  for (const file of ["../scripts/build-component-fixtures.mjs", "../scripts/look-pages.mjs", "./components.test.mjs", "./readme.test.mjs"]) {
    const text = await readFile(fileURLToPath(new URL(file, import.meta.url)), "utf8");
    assert.match(text, /import \{[^}]*SECTIONS_1_1[^}]*\} from "[^"]*commands\/add\.mjs"/, file);
    assert.ok(!/\["(?:hero|cta)", "(?:proof|gallery)"/.test(text), file);
  }
});

test("no announcement layout loops: no marquee, no keyframes, nothing infinite; dismissal comes from the top banner", () => {
  const p = section("announcement");
  for (const l of p.layouts) {
    assert.ok(!dataElements(l.html).includes("marquee"), l.id);
    assert.doesNotMatch(`${l.css}\n${p.css}`, /@keyframes|infinite/, l.id);
  }
  for (const id of ["top-line", "band"]) assert.match(layout(p, id).html, /data-element="top-banner"[^>]*data-close="\{\{close-label\}\}"/, id);
  assert.match(p.html, /<time class="announcement__date" datetime="\{\{date-iso\}\}">/);
});

// --- In a browser ---------------------------------------------------------------------------------------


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
      if (el.closest('[data-element="skip-link"]') || el.closest('[data-part="busy"]') || el.closest("dialog:not([open])") || el.closest("[popover]:not(:popover-open)")) continue;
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

const DESTINATIONS = ["#classes", "#studio-hire", "#shop", "#journal"];
// The destinations a visitor can see and take without opening anything.
const visibleDestinations = (page) =>
  page.evaluate((hrefs) => hrefs.filter((h) => [...document.querySelectorAll(`section[data-piece] a[href="${h}"]`)].some((a) => !a.closest("dialog") && a.checkVisibility() && a.getBoundingClientRect().width > 0)), DESTINATIONS);

for (const layoutId of LAYOUTS.header) {
  test(`header ${layoutId}: on a phone the menu opens, keeps focus inside, closes on Escape and gives focus back; with no script the destinations stay on the page`, { skip: noBrowser, timeout: 120000 }, async () => {
    const url = await pageFor(section("header"), layoutId);
    const { context, page } = await open(url, { width: 390, height: 844 });
    try {
      const button = page.locator('[data-element="mobile-menu"] [data-part="open"]');
      assert.equal(await button.isVisible(), true, "the menu button shows at 390");
      await button.click();
      const panel = page.locator('[data-element="mobile-menu"] dialog');
      await panel.waitFor({ state: "visible" });
      assert.equal(await button.getAttribute("aria-expanded"), "true");
      for (let i = 0; i < 9; i += 1) {
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest("dialog[open]"))), true, `focus inside the menu after ${i + 1} Tab`);
      }
      const links = await panel.locator("nav a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
      assert.deepEqual(links, DESTINATIONS);
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-part")), "open", "focus back on the menu button");
    } finally {
      await context.close();
    }
    const off = await open(url, { width: 390, height: 844, js: false });
    try {
      // The mega menu's first destination is the button that opens its panel, a native popover that needs no script.
      const mega = layoutId === "mega-menu";
      assert.deepEqual(await visibleDestinations(off.page), mega ? DESTINATIONS.slice(1) : DESTINATIONS, "every destination on the page with no script");
      if (mega) {
        assert.equal(await off.page.locator('[data-part="trigger"]').isVisible(), true, "the panel button with no script");
      }
      assert.equal(await off.page.locator('[data-element="mobile-menu"] [data-part="open"]').isVisible(), false, "no menu button that needs a script");
    } finally {
      await off.context.close();
    }
  });
}

test("header: on a computer the bars show every destination, and the menu-only and breadcrumb layouts show the menu button", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const layoutId of LAYOUTS.header) {
    const { context, page } = await open(await pageFor(section("header"), layoutId), { width: 1440 });
    try {
      const menu = await page.locator('[data-element="mobile-menu"] [data-part="open"]').isVisible();
      if (["menu-only", "breadcrumb"].includes(layoutId)) {
        assert.equal(menu, true, `${layoutId} menu button`);
      } else {
        assert.equal(menu, false, `${layoutId} has no menu button on a computer`);
        const shown = await visibleDestinations(page);
        // The mega menu's first destination is the button that opens its panel.
        assert.deepEqual(shown, layoutId === "mega-menu" ? DESTINATIONS.slice(1) : DESTINATIONS, layoutId);
      }
    } finally {
      await context.close();
    }
  }
});

for (const layoutId of ["top-line", "band"]) {
  test(`announcement ${layoutId}: a real dismiss button hides it and moves focus on; with no script there is no button and the text stays`, { skip: noBrowser, timeout: 120000 }, async () => {
    const url = await pageFor(section("announcement"), layoutId);
    const { context, page, errors } = await open(url);
    try {
      const close = page.locator('[data-element="top-banner"] button[data-part="close"]');
      assert.equal(await close.count(), 1);
      assert.ok((await close.getAttribute("aria-label")).length > 0);
      await close.focus();
      await page.keyboard.press("Enter");
      await page.locator('[data-element="top-banner"]').waitFor({ state: "hidden" });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
    const off = await open(url, { js: false });
    try {
      assert.equal(await off.page.locator('[data-element="top-banner"] button').count(), 0);
      assert.equal(await off.page.locator('[data-element="top-banner"] [data-part="message"]').isVisible(), true);
    } finally {
      await off.context.close();
    }
  });
}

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

// The default of each section through check-design on Swiss at 1440: no fail, no hint.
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

test("every header layout is a banner landmark and every footer layout a contentinfo landmark", { skip: noBrowser, timeout: 180000 }, async () => {
  for (const [id, role] of [["header", "banner"], ["footer", "contentinfo"]]) {
    for (const l of section(id).layouts) {
      const { context, page } = await open(await pageFor(section(id), l.id), { width: 1440 });
      try {
        assert.equal(await page.getByRole(role).count(), 1, `${id} ${l.id}: one ${role}`);
        const tree = await page.locator("body").ariaSnapshot();
        assert.match(tree, new RegExp(`^\\s*- ${role}\\b`, "m"), `${id} ${l.id}: ${role} in the accessibility tree`);
      } finally {
        await context.close();
      }
    }
  }
});

test("footer: the wordmark's columns are not four equal ones, the sign-up rest is one line, the sitemap uses the band", { skip: noBrowser, timeout: 120000 }, async () => {
  const p = section("footer");
  {
    const { context, page } = await open(await pageFor(p, "wordmark"), { width: 1440 });
    try {
      const widths = await page.evaluate(() => [...document.querySelectorAll(".footer-mark__group, .footer-mark__contact")].map((e) => e.getBoundingClientRect().width));
      assert.equal(widths.length, 4);
      assert.ok(Math.abs(widths[3] - widths[0]) / widths[0] > 0.25, `contact column differs from a group column: ${widths}`);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await open(await pageFor(p, "sign-up"), { width: 1440 });
    try {
      const tops = await page.evaluate(() => [...document.querySelectorAll(".footer-letter__rest a")].map((a) => Math.round(a.getBoundingClientRect().top + a.getBoundingClientRect().height / 2)));
      assert.ok(tops.length >= 6, "the rest holds the name, the destinations and the contact links");
      assert.ok(Math.max(...tops) - Math.min(...tops) <= 24, `one line: ${tops}`);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await open(await pageFor(p, "sitemap"), { width: 1440 });
    try {
      const reach = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".footer-map__group")].map((g) => g.getBoundingClientRect().right)) / document.documentElement.clientWidth);
      assert.ok(reach > 0.8, `the index reaches ${Math.round(reach * 100)}% across`);
    } finally {
      await context.close();
    }
  }
});

test("header breadcrumb: the page you are on is not underlined like a link", { skip: noBrowser, timeout: 60000 }, async () => {
  const { context, page } = await open(await pageFor(section("header"), "breadcrumb"), { width: 1440 });
  try {
    const line = await page.evaluate(() => getComputedStyle(document.querySelector('[data-element="breadcrumb"] a[aria-current="page"]')).textDecorationLine);
    assert.equal(line, "none");
  } finally {
    await context.close();
  }
});

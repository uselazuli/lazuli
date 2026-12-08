// The hero layouts: the twelve anatomies listed after the 1.1 default, each made of the elements it names, with
// the variants that apply to it. Static checks read the manifest, the markup and the CSS; the render checks open
// each layout alone on the synthetic Brand (as visual-check builds the page) at 1440 and 390: no script error,
// nothing hidden at rest in the first view, every element styled, complete with JavaScript off and still under
// reduced motion. The default goes through check-design on Swiss at 1440.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyFonts, lazuliMdFor, loadItems } from "../scripts/look-pages.mjs";
import { itemCss, itemElements } from "../src/commands/show-catalog.mjs";
import { add, formatAdd } from "../src/commands/add.mjs";
import { withDeps } from "../src/components/load.mjs";
import { noBrowser } from "./helpers/browser.mjs";
import { dataElements, defaultOnSwiss, open, pagesIn } from "./helpers/sections.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-hero-"));
after(() => rm(dir, { recursive: true, force: true }));
await copyFonts(dir);
const { elements, pieces } = await loadItems();
const hero = pieces.find((p) => p.id === "hero");
const elementIds = new Set(elements.map((e) => e.id));

const LAYOUTS = [
  "default",
  "statement",
  "split-media",
  "editorial-columns",
  "product-in-use",
  "video-loop",
  "live-demo",
  "index-of-links",
  "full-bleed-poster",
  "big-number",
  "collage",
  "search-first",
  "manifesto-lines",
];
const layout = (id) => hero.layouts.find((l) => l.id === id);

test("hero lists the 1.1 default first, then the twelve layouts", () => {
  assert.deepEqual(hero.layouts.map((l) => l.id), LAYOUTS);
  assert.equal(layout("default").html, hero.html);
});

test("each layout names exactly the elements its markup holds, each a loaded element", () => {
  for (const l of hero.layouts) {
    const inMarkup = dataElements(l.html);
    for (const id of inMarkup) assert.ok(elementIds.has(id), `${l.id}: ${id} is a loaded element`);
    // An element used by another (a field's field-message) comes with it and need not be named.
    const used = new Set(l.elements.flatMap((id) => elements.find((e) => e.id === id).uses));
    assert.deepEqual(inMarkup.filter((id) => !used.has(id)).sort(), [...l.elements].sort(), l.id);
  }
});

test("each layout's CSS is scoped to its own modifier class, so it never touches another layout", () => {
  for (const l of hero.layouts.slice(1)) {
    assert.match(l.html, new RegExp(`^<section data-piece="hero" class="hero hero--${l.id}"`, "m"), l.id);
    const bare = l.css.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...bare.matchAll(/(^|})\s*([^{}@]+?)\s*\{/g)].map((m) => m[2].trim()).filter((s) => !/^(from|to|\d+%)$/.test(s));
    for (const group of selectors) {
      for (const s of group.split(",").map((x) => x.trim())) assert.match(s, new RegExp(`\\.hero--${l.id}\\b`), `${l.id}: ${s}`);
    }
  }
});

test("hero-standoff is listed where the layout ships its markup for it; hero-bleed stays on the default", () => {
  for (const l of hero.layouts.slice(1)) {
    assert.ok(!l.variants.includes("hero-bleed"), `${l.id} lists hero-bleed`);
    if (l.variants.includes("hero-standoff")) assert.match(l.variantHtml["hero-standoff"], /hero--standoff/, l.id);
  }
  assert.ok(hero.layouts.slice(1).some((l) => l.variants.includes("hero-standoff")));
});

test("only the layouts led by an element whose parts share one box list a hint of their own, UR3 with its reason", () => {
  const listed = Object.fromEntries(hero.layouts.filter((l) => l.expected).map((l) => [l.id, l.expected.hint.map((h) => h.rule)]));
  assert.deepEqual(listed, { "video-loop": ["UR3"], "live-demo": ["UR3"] });
  for (const id of Object.keys(listed)) assert.ok(layout(id).expected.hint[0].reason.length > 40, id);
});

test("video loop never plays by itself: no autoplay, a poster, the film loops once a person plays it", () => {
  const html = layout("video-loop").html;
  assert.doesNotMatch(html, /\bautoplay\b/);
  assert.match(html, /poster="\{\{/);
  assert.match(html, /<video[^>]*\bloop\b/);
});

test("the CSS of a section brings the elements its layouts are made of, and add --layout brings them too", async () => {
  const css = itemCss(hero);
  for (const id of new Set(hero.layouts.flatMap((l) => l.elements))) {
    assert.ok(css.includes(elements.find((e) => e.id === id).css.trim().slice(0, 200)), id);
  }
  assert.ok(itemElements(hero).some((e) => e.id === "field-message"), "a used element comes with its user");
  const r = await add({ piece: "hero", layout: "search-first", look: "Swiss", inline: true, cwd: join(import.meta.dirname, "fixtures", "elements") });
  assert.ok(r.markup.includes('[data-element="search-field"]'), "search-field CSS in the inline markup");
  assert.ok(r.markup.includes('[data-element="field-message"]'), "field-message CSS in the inline markup");
  assert.match(r.markup, /<script>[\s\S]*lazuliMotion/, "the runtime and the element scripts come with it");
});

test("add --layout writes the files of the elements the layout is made of before the section's, and prints their order", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-hero-add-"));
  try {
    await writeFile(join(cwd, "LAZULI.md"), await lazuliMdFor("Swiss"));
    const r = await add({ piece: "hero", layout: "search-first", cwd });
    const dir = join(cwd, "lazuli");
    // The files follow from the layout: each element it is made of after the ones it uses, then the section's own.
    const used = withDeps(hero.layouts.find((l) => l.id === "search-first").elements.map((id) => elements.find((e) => e.id === id)));
    assert.ok(used.length > hero.layouts.find((l) => l.id === "search-first").elements.length, "the layout brings an element it does not list");
    const css = ["tokens.css", ...used.map((e) => `${e.id}.css`), "hero.css"];
    const js = ["lazuli-motion.js", ...used.filter((e) => e.script && e.js).map((e) => `${e.id}.js`)];
    assert.deepEqual(r.written, [...css, ...js].map((f) => join(dir, f)));
    assert.deepEqual(r.stylesheets, css.map((f) => `lazuli/${f}`));
    assert.deepEqual(r.scripts, js.map((f) => `lazuli/${f}`));
    const out = formatAdd(r);
    assert.ok(out.includes(`
Link the stylesheets in this order: ${css.map((f) => `lazuli/${f}`).join(", ")}
`), out);
    assert.ok(out.endsWith(`Load the scripts in this order: ${js.map((f) => `<script type="module" src="lazuli/${f}"></script>`).join(" ")}`), out);
    const read = (f) => readFile(join(dir, f), "utf8");
    assert.ok((await read("search-field.css")).includes('[data-element="search-field"]'));
    assert.ok((await read("field-message.css")).includes('[data-element="field-message"]'));
    const own = await read("hero.css");
    assert.ok(own.includes(".hero--search-first"), "the layout CSS is in the section file");
    assert.ok(!own.includes('[data-element="search-field"] {'), "the element CSS is not repeated in the section file");
    assert.ok((await read("search-field.js")).includes(elements.find((e) => e.id === "search-field").js.trim().slice(0, 120)));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("add --layout for a layout made of no element writes the tokens and the section only, with no order lines", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-hero-add-"));
  try {
    await writeFile(join(cwd, "LAZULI.md"), await lazuliMdFor("Swiss"));
    const r = await add({ piece: "hero", layout: "statement", cwd });
    assert.deepEqual(r.written, ["tokens.css", "hero.css"].map((f) => join(cwd, "lazuli", f)));
    assert.equal(r.stylesheets, undefined);
    assert.deepEqual(r.scripts, []);
    const out = formatAdd(r);
    assert.doesNotMatch(out, /Link the stylesheets|Load the scripts/);
    assert.ok((await readFile(join(cwd, "lazuli", "hero.css"), "utf8")).includes(".hero--statement"));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

// One page with the hero in a layout, on Atelier unless a look is named.
const basePage = pagesIn(dir);
const pageFor = (id, { look = "Atelier", theme = "light" } = {}) => basePage(hero, id, { look, theme });

// Every text and image in the first view that is hidden at rest (opacity near 0 or visibility hidden on it or an
// ancestor), and every element root whose CSS did not load (it keeps the user agent display of its tag).
const restProblems = (page) =>
  page.evaluate(() => {
    const out = [];
    const section = document.querySelector('section[data-piece="hero"]');
    const shown = (el) => {
      for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (Number(s.opacity) < 0.05 || s.visibility === "hidden") return false;
      }
      return true;
    };
    for (const el of section.querySelectorAll("h1, p, a, li, img, video, label, input, figcaption, kbd")) {
      if (el.closest("[hidden]") || el.closest("video")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      if (!shown(el)) out.push(`hidden at rest: ${el.tagName.toLowerCase()} ${el.textContent.trim().slice(0, 40)}`);
    }
    for (const el of section.querySelectorAll("[data-element]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0) out.push(`${el.dataset.element} has no width`);
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`sideways scroll: ${document.documentElement.scrollWidth} > ${innerWidth}`);
    return out;
  });

for (const id of LAYOUTS.slice(1)) {
  for (const width of [1440, 390]) {
    test(`hero ${id} at ${width}: no error, nothing hidden at rest, every element styled`, { skip: noBrowser }, async () => {
      const url = await pageFor(id);
      const { context, page, errors } = await open(url, { width });
      try {
        assert.deepEqual(errors, []);
        assert.deepEqual(await restProblems(page), []);
      } finally {
        await context.close();
      }
    });
  }

  test(`hero ${id}: complete with JavaScript off and still under reduced motion`, { skip: noBrowser }, async () => {
    const url = await pageFor(id, { look: "Brut", theme: "dark" });
    const off = await open(url, { width: 1440, js: false });
    try {
      assert.deepEqual(await restProblems(off.page), []);
    } finally {
      await off.context.close();
    }
    const still = await open(url, { width: 1440, reducedMotion: "reduce" });
    try {
      await still.page.waitForTimeout(300);
      const running = await still.page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && !(a.effect?.getComputedTiming?.().duration <= 0)).map((a) => a.animationName ?? a.transitionProperty ?? "animation"));
      assert.deepEqual(running, []);
      assert.deepEqual(still.errors, []);
      assert.deepEqual(await restProblems(still.page), []);
    } finally {
      await still.context.close();
    }
  });
}

// The rest check skips what is inside the video, so the film's own box is checked here: with JavaScript off the poster
// stands in the first view, shown, at a real size, and it names a picture (the catalog inlines it as a data URL).
test("video loop with JavaScript off: the poster box stands in the first view", { skip: noBrowser }, async () => {
  const url = await pageFor("video-loop", { look: "Brut", theme: "dark" });
  for (const width of [1440, 390]) {
    const { context, page } = await open(url, { width, js: false });
    try {
      const box = await page.evaluate(() => {
        const video = document.querySelector('[data-element="video-frame"] video');
        const r = video.getBoundingClientRect();
        let shown = true;
        for (let n = video; n && n !== document.documentElement; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (Number(s.opacity) < 0.05 || s.visibility === "hidden" || s.display === "none") shown = false;
        }
        const poster = video.getAttribute("poster") ? new URL(video.getAttribute("poster"), location.href).href : "";
        return { top: r.top, bottom: r.bottom, width: r.width, height: r.height, view: innerHeight, viewWidth: innerWidth, shown, poster };
      });
      assert.ok(box.shown, `${width}: the video is shown`);
      assert.match(box.poster, /^data:image\/svg\+xml;base64,.{200}/, `${width}: the video has a poster picture`);
      assert.ok(box.width >= box.viewWidth * 0.5 && box.height >= 120, `${width}: the film has a real size (${box.width} x ${box.height})`);
      assert.ok(box.top < box.view && box.bottom > 0, `${width}: the film starts in the first view (top ${box.top})`);
      assert.ok(Math.min(box.bottom, box.view) - Math.max(box.top, 0) >= Math.min(box.height, box.view) * 0.4, `${width}: at least 40% of the film is in the first view`);
    } finally {
      await context.close();
    }
  }
});

test("live demo works: moving the slider moves the seam", { skip: noBrowser }, async () => {
  const url = await pageFor("live-demo");
  const { context, page } = await open(url, { width: 1440 });
  try {
    const before = await page.evaluate(() => getComputedStyle(document.querySelector('[data-element="compare-slider"]')).getPropertyValue("--compare").trim());
    await page.focus('[data-element="compare-slider"] input');
    for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
    const now = await page.evaluate(() => getComputedStyle(document.querySelector('[data-element="compare-slider"]')).getPropertyValue("--compare").trim());
    assert.notEqual(now, before);
  } finally {
    await context.close();
  }
});

test("hero default: check-design on Swiss at 1440 gives no fail and only the listed hints", { skip: noBrowser, timeout: 600000 }, async () => {
  const r = await defaultOnSwiss(dir, hero);
  assert.deepEqual(r.fails, []);
  assert.deepEqual(r.unchecked, []);
  assert.deepEqual(r.unlisted, []);
  assert.ok((await readFile(r.file, "utf8")).includes('data-piece="hero"'));
});

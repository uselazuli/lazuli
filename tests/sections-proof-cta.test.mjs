// The layouts of the proof and cta sections: what each one is made of and lists (static), what add gives for a
// layout made of elements, a render of every layout and of each layout's variant markup in a real browser (no
// console error, nothing hidden at rest in the first view, every data-element a loaded element, complete with
// JavaScript off), the long fixture copy at 390 px with nothing running off the side, and the default of each
// section through check-design on Swiss at 1440.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { add } from "../src/commands/add.mjs";
import { KIT_COMPONENTS_DIR, loadPieces, withDeps } from "../src/components/load.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { copyFonts, loadItems } from "../scripts/look-pages.mjs";
import { noBrowser } from "./helpers/browser.mjs";
import { dataElements, defaultOnSwiss, open, pagesIn } from "./helpers/sections.mjs";

const FIX = fileURLToPath(new URL("./fixtures/components/", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-proof-cta-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p.layouts.find((l) => l.id === id);

const LAYOUTS = {
  proof: ["default", "logo-wall", "marquee", "trust-strip", "numbers-row", "press-quotes", "awards", "certifications"],
  cta: ["default", "split-image", "card", "inline-email", "sticky-bar", "closing-statement"],
};
const VARIANTS = {
  proof: { default: ["proof-duotone"], "press-quotes": ["proof-duotone"] },
  cta: { default: ["cta-quiet"], "split-image": ["cta-quiet"], card: ["cta-quiet"], "closing-statement": ["cta-quiet"] },
};
const ELEMENTS = {
  proof: { "logo-wall": ["logo-tile", "link"], marquee: ["marquee"], "numbers-row": ["stat", "link"], "press-quotes": ["quote", "link"], awards: ["badge"], certifications: ["definition-list", "link"] },
  cta: { "split-image": ["image-frame", "button"], card: ["button"], "inline-email": ["text-field", "button"], "sticky-bar": ["button"], "closing-statement": ["definition-list", "button", "back-to-top"] },
};

for (const id of ["proof", "cta"]) {
  test(`${id} lists its layouts, the default first, each with the elements it is made of and the variants that apply`, () => {
    const p = section(id);
    assert.deepEqual(p.layouts.map((l) => l.id), LAYOUTS[id]);
    for (const l of p.layouts) {
      assert.deepEqual(l.variants, VARIANTS[id][l.id] ?? [], `${id} ${l.id} variants`);
      assert.deepEqual(l.elements, ELEMENTS[id][l.id] ?? [], `${id} ${l.id} elements`);
      if (l.id === "default") continue;
      assert.match(l.html.trim(), new RegExp(`^<!--[\\s\\S]*?-->\\s*<section data-piece="${id}" data-layout="${l.id}"`), `${id} ${l.id} markup root`);
      // Every element the markup holds is listed or used by a listed one, and every listed one is in the markup.
      const used = new Set(withDeps(l.uses).map((e) => e.id));
      for (const markup of [l.html, ...Object.values(l.variantHtml)]) {
        for (const e of dataElements(markup)) assert.ok(used.has(e), `${id} ${l.id}: data-element ${e} is not a listed element`);
      }
      for (const e of l.elements) assert.ok(dataElements(l.html).includes(e), `${id} ${l.id}: lists ${e} but the markup holds none`);
      // Layout CSS is scoped to its own layout, so every layout can sit on one catalog page.
      const selectors = l.css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@[a-z-]+[^{]*\{/g, "").match(/[^{}]+(?=\{)/g) ?? [];
      for (const s of selectors.flatMap((x) => x.split(",")).map((x) => x.trim()).filter(Boolean)) {
        assert.ok(s.includes(`[data-layout="${l.id}"]`), `${id} ${l.id}: the selector ${s} is not scoped to the layout`);
      }
    }
  });
}

test("every link of a proof layout is the link element, with no link drawn by the layout CSS", () => {
  for (const l of section("proof").layouts.slice(1)) {
    for (const a of l.html.match(/<a\b[^>]*>/g) ?? []) assert.match(a, /data-element="(link|button)"/, `${l.id}: ${a}`);
    assert.doesNotMatch(l.css, /text-decoration-line: underline/, `${l.id} draws its own link`);
  }
});

test("every link of a proof layout's variant markup is the link element too: the press quotes in duotone link the originals with it", () => {
  const press = layout(section("proof"), "press-quotes");
  assert.ok(press.elements.includes("link"), "press quotes lists the link element");
  assert.match(press.variantHtml["proof-duotone"] ?? "", /<p class="proof__originals"><a data-element="link"/);
  for (const l of section("proof").layouts.slice(1)) {
    for (const [v, html] of Object.entries(l.variantHtml)) {
      for (const a of html.match(/<a\b[^>]*>/g) ?? []) assert.match(a, /data-element="(link|button)"/, `${l.id} ${v}: ${a}`);
    }
  }
});

test("the numbers row gives every figure its source next to it (CR13)", () => {
  const html = layout(section("proof"), "numbers-row").html;
  const stats = html.match(/data-element="stat"/g).length;
  assert.ok(stats >= 3);
  assert.equal((html.match(/class="proof-numbers__source"[^>]*>\{\{num-\d-source\}\}/g) ?? []).length, stats);
});

test("the marquee layout runs the marquee element with its pause and play words", () => {
  const html = layout(section("proof"), "marquee").html;
  assert.match(html, /<section data-element="marquee" data-form="logos"[^>]*>/);
  assert.match(html, /data-lz-pause="\{\{pause\}\}" data-lz-play="\{\{play\}\}"/);
});

test("the sticky bar can be folded away with no script, and keeps clear of the safe areas", () => {
  const l = layout(section("cta"), "sticky-bar");
  assert.match(l.html, /<details class="cta-bar__fold" open>\s*<summary class="cta-bar__toggle">/);
  assert.match(l.css, /position: sticky;/);
  for (const side of ["bottom", "left", "right"]) assert.match(l.css, new RegExp(`env\\(safe-area-inset-${side}`), side);
});

test("a layout lists the hints its own anatomy shows, each with its own reason, and the loader refuses an unknown rule there", async () => {
  const split = layout(section("cta"), "split-image");
  assert.deepEqual(split.expected.hint.map((h) => h.rule), ["RV9", "PA11"]);
  // The defaults keep the section's expected; no layout copies another hint's reason.
  const reasons = [];
  for (const id of ["proof", "cta"]) {
    const p = section(id);
    assert.equal(p.layouts[0].expected, undefined, `${id} default`);
    for (const l of p.layouts.slice(1)) for (const h of l.expected?.hint ?? []) reasons.push(h.reason);
    for (const h of p.expected.hint) reasons.push(h.reason);
  }
  assert.ok(reasons.every((r) => r.length > 40));
  assert.equal(new Set(reasons).size, reasons.length, "a hint reason copied from another");
  const kitDir = join(dir, "kit-unknown-hint");
  await cp(join(KIT_COMPONENTS_DIR, "cta"), join(kitDir, "cta"), { recursive: true });
  const yaml = join(kitDir, "cta", "piece.yaml");
  await writeFile(yaml, (await readFile(yaml, "utf8")).replace("- { rule: RV9, reason:", "- { rule: ZZ9, reason:"));
  const { pieces: loaded, problems } = await loadPieces({ dir: kitDir, rules: (await loadKit({ dirs: [KIT_RULES_DIR] })).rules, elements });
  assert.equal(loaded.length, 0);
  assert.deepEqual(problems, ["cta: layout split-image unknown rule ZZ9 in expected.hint"]);
});

test("every slot of every layout and layout variant has catalog copy", async () => {
  for (const id of ["proof", "cta"]) {
    const p = section(id);
    const copy = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
    for (const l of p.layouts) {
      for (const markup of [l.html, ...Object.values(l.variantHtml)]) {
        for (const [, slot] of markup.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) assert.ok(copy[slot] !== undefined, `${id} ${l.id}: catalog.yaml has no ${slot}`);
      }
    }
  }
});

test("add gives a layout made of elements with their CSS, the runtime and their scripts", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-add-layout-"));
  try {
    await cp(join(FIX, "LAZULI.md"), join(cwd, "LAZULI.md"));
    const r = await add({ piece: "proof", layout: "marquee", look: "Brut", cwd });
    const names = r.written.map((f) => f.slice(cwd.length + 1).replace(/\\/g, "/"));
    assert.deepEqual(names, ["lazuli/tokens.css", "lazuli/logo-tile.css", "lazuli/marquee.css", "lazuli/proof.css", "lazuli/lazuli-motion.js", "lazuli/marquee.js"]);
    assert.deepEqual(r.stylesheets, ["lazuli/tokens.css", "lazuli/logo-tile.css", "lazuli/marquee.css", "lazuli/proof.css"]);
    assert.deepEqual(r.scripts, ["lazuli/lazuli-motion.js", "lazuli/marquee.js"]);
    const inline = await add({ piece: "cta", layout: "inline-email", look: "Brut", inline: true, cwd });
    assert.match(inline.markup, /\[data-element="field-message"\]/);
    assert.match(inline.markup, /\[data-element="text-field"\]/);
    assert.match(inline.markup, /<script>\n[\s\S]*lazuliMotion/);
    const plain = await add({ piece: "proof", layout: "trust-strip", look: "Brut", inline: true, cwd });
    assert.doesNotMatch(plain.markup, /<script>/);
    // A variant's own markup brings only the elements it holds: the quiet card has no button.
    const quiet = await add({ piece: "cta", layout: "card", variant: "cta-quiet", look: "Brut", inline: true, cwd });
    assert.doesNotMatch(quiet.markup, /^\[data-element="button"\] \{/m);
    const closing = await add({ piece: "cta", layout: "closing-statement", variant: "cta-quiet", look: "Brut", cwd });
    const files = closing.written.map((f) => f.slice(cwd.length + 1).replace(/\\/g, "/"));
    assert.ok(!files.includes("lazuli/button.css"), files.join(", "));
    assert.ok(files.includes("lazuli/definition-list.css") && files.includes("lazuli/back-to-top.css"), files.join(", "));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

// --- In a browser ---------------------------------------------------------------------------------------

await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));

// A page with one layout (or a layout's variant markup) of a section alone, on Swiss, as visual-check builds it.
const basePage = pagesIn(dir);
function pageFor(p, layoutId, { variant, ...options } = {}) {
  if (!variant) return basePage(p, layoutId, options);
  const l = layout(p, layoutId);
  return basePage(p, layoutId, { ...options, html: l.variantHtml[variant], css: `${l.css ?? ""}\n${p.variants.find((v) => v.id === variant).css}` });
}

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
      if (el.closest("summary") || el.closest('[data-part="name"]') || el.closest('[data-part="busy"]')) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
        if (el.closest("details:not([open])")) continue;
        out.push(`${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
      }
    }
    return out;
  });

const cases = [];
for (const id of ["proof", "cta"]) {
  const p = section(id);
  for (const l of p.layouts.slice(1)) {
    cases.push([p, l.id, undefined]);
    for (const v of Object.keys(l.variantHtml)) cases.push([p, l.id, v]);
  }
}

for (const [p, layoutId, variant] of cases) {
  test(`${p.id} ${layoutId}${variant ? ` ${variant}` : ""}: renders with no error, nothing hidden at rest, only loaded elements, complete with no script`, { skip: noBrowser, timeout: 120000 }, async () => {
    const url = await pageFor(p, layoutId, { variant });
    for (const js of [true, false]) {
      const { context, page, errors } = await open(url, { js });
      try {
        assert.deepEqual(errors, [], `errors with js ${js}`);
        assert.deepEqual(await hiddenAtRest(page), [], `hidden at rest with js ${js}`);
        const marked = await page.evaluate(() => [...new Set([...document.querySelectorAll("[data-element]")].map((e) => e.dataset.element))]);
        for (const e of marked) assert.ok(loaded.has(e), `${e} is a loaded element`);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(wide <= 0, `nothing runs off the side at 1440 (${wide}px)`);
      } finally {
        await context.close();
      }
    }
  });
}

test("proof marquee: the runtime adds the pause control at the start of the band, and a press pauses it", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor(section("proof"), "marquee"));
  try {
    assert.deepEqual(errors, []);
    const toggle = page.locator('[data-element="marquee"] .lz-marquee-toggle');
    await toggle.waitFor();
    assert.equal(await page.locator('[data-element="marquee"]').getAttribute("data-state"), "playing");
    await toggle.click();
    assert.equal(await page.locator('[data-element="marquee"]').getAttribute("data-state"), "paused");
  } finally {
    await context.close();
  }
});

test("cta sticky bar: folding it leaves only its small tab, which brings it back", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor(section("cta"), "sticky-bar"), { width: 390, height: 800 });
  try {
    const bar = page.locator('section[data-layout="sticky-bar"]');
    const open = (await bar.boundingBox()).height;
    await page.locator(".cta-bar__toggle").click();
    const folded = (await bar.boundingBox()).height;
    assert.ok(folded < open / 2, `folded ${folded} against ${open}`);
    assert.equal(await page.locator(".cta-bar__title").isVisible(), false);
    await page.locator(".cta-bar__toggle").click();
    assert.equal(await page.locator(".cta-bar__title").isVisible(), true);
  } finally {
    await context.close();
  }
});

// The long copy of copy.yaml (proof-layouts, cta-layouts) over the catalog copy, at 390 px: nothing runs off the side.
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
for (const id of ["proof", "cta"]) {
  test(`${id}: every layout holds the long fixture copy at 390 with nothing running off the side`, { skip: noBrowser, timeout: 120000 }, async () => {
    const p = section(id);
    const long = longCopy[`${id}-layouts`]?.en;
    assert.ok(long && Object.keys(long).length > 0, `copy.yaml has ${id}-layouts`);
    const tmp = await mkdtemp(join(dir, `${id}-long-`));
    await cp(p.dir, tmp, { recursive: true });
    const catalog = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
    await writeFile(join(tmp, "catalog.yaml"), YAML.stringify({ ...catalog, ...long }));
    for (const l of p.layouts.slice(1)) {
      const url = await pageFor({ ...p, dir: tmp, layouts: p.layouts }, l.id, { theme: "dark", look: "Brut" });
      const { context, page, errors } = await open(url, { width: 390, height: 844 });
      try {
        assert.deepEqual(errors, [], l.id);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(wide <= 0, `${id} ${l.id}: ${wide}px run off the side at 390`);
      } finally {
        await context.close();
      }
    }
  });
}

// The default of each section through check-design on Swiss at 1440: no fail, only the listed hints.
for (const id of ["proof", "cta"]) {
  test(`${id}: the default passes check-design on Swiss at 1440 with only its listed hints`, { skip: noBrowser, timeout: 300000 }, async () => {
    const p = section(id);
    assert.ok(p, `${id} loads`);
    const r = await defaultOnSwiss(dir, p);
    assert.deepEqual(r.fails, []);
    assert.deepEqual(r.unchecked, []);
    assert.deepEqual(r.unlisted, []);
  });
}

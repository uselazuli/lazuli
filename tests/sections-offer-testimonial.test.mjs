// The layouts of the offer and testimonial sections: each loads with the elements it names, renders complete in its
// first still frame (no error, nothing hidden at rest in the first view, with the script and without), and keeps the
// behavior its anatomy promises (the usage slider's total follows the range, the period switch shows one price, the
// star score is said in words). The default of each section passes check-design on Swiss at 1440. Each page holds
// the section alone on the synthetic Brand, built as visual-check builds it.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import YAML from "yaml";
import { add } from "../src/commands/add.mjs";
import { withDeps } from "../src/components/load.mjs";
import { catalogCopy, fillSlots, itemScripts, pageHtml } from "../src/commands/show-catalog.mjs";
import { barePage, copyFonts, fontCss, lazuliMdFor, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { noBrowser } from "./helpers/browser.mjs";
import { dataElements, defaultOnSwiss, open as openPage } from "./helpers/sections.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-offer-testimonial-"));
after(() => rm(dir, { recursive: true, force: true }));
await copyFonts(dir);
const { elements, pieces } = await loadItems();
const pieceOf = (id) => pieces.find((p) => p.id === id);

const LAYOUTS = {
  offer: ["default", "tiers", "single-plan", "comparison-table", "usage-slider", "monthly-yearly", "on-request", "service-bundle"],
  testimonial: ["default", "single-quote", "wall", "carousel", "video", "quote-with-result", "chat", "star-rating"],
};
// The break variants each layout lists (the default takes every variant of the section).
const VARIANTS = {
  offer: { default: ["offer-equals"], "comparison-table": ["offer-equals"] },
  testimonial: { default: ["testimonial-punch"], "single-quote": ["testimonial-punch"] },
};

const layoutDeps = (layout) => withDeps(layout.uses ?? []);
const marked = (html) => dataElements(html).sort();

for (const [id, ids] of Object.entries(LAYOUTS)) {
  test(`${id}: the layouts are ${ids.join(", ")}, each listing the variants that apply to it`, () => {
    const p = pieceOf(id);
    assert.ok(p, `${id} loads`);
    assert.deepEqual(p.layouts.map((l) => l.id), ids);
    for (const l of p.layouts) assert.deepEqual(l.variants, VARIANTS[id][l.id] ?? [], `${id} ${l.id}`);
  });

  test(`${id}: every layout names exactly the elements its markup holds, each a loaded element`, () => {
    const p = pieceOf(id);
    for (const l of p.layouts.slice(1)) {
      const named = withDeps(l.elements.map((e) => elements.find((x) => x.id === e))).map((e) => e.id).sort();
      assert.deepEqual(marked(l.html), named, `${id} ${l.id}`);
      assert.ok(l.elements.length > 0, `${id} ${l.id} is composed of elements`);
      assert.deepEqual(layoutDeps(l).map((e) => e.id).sort(), named, `${id} ${l.id} brings its elements`);
    }
  });

  test(`${id}: the catalog copy fills every slot of every layout, and the manifest lists each slot`, async () => {
    const p = pieceOf(id);
    const copy = await catalogCopy(p);
    for (const l of p.layouts) {
      const slots = [...l.html.matchAll(/\{\{([a-z0-9-]+)\}\}/g)].map((m) => m[1]);
      assert.deepEqual(slots.filter((s) => copy[s] === undefined), [], `${id} ${l.id} copy`);
      assert.deepEqual(slots.filter((s) => !p.slots.includes(s)), [], `${id} ${l.id} manifest slots`);
    }
  });
}

test("the tiers are never three equal plans with the middle one leading: four steps of unequal reach, the lead one named in words", () => {
  const tiers = pieceOf("offer").layouts.find((l) => l.id === "tiers");
  const plans = tiers.html.match(/data-tier=/g) ?? [];
  assert.equal(plans.length, 4);
  assert.equal((tiers.html.match(/data-primary/g) ?? []).length, 1);
  assert.match(tiers.html, /\{\{tier-lead\}\}/);
});

test("offer-equals on the comparison table recommends no column: no cell is marked as the lead and no action leads", () => {
  const compare = pieceOf("offer").layouts.find((l) => l.id === "comparison-table");
  const equals = compare.variantHtml["offer-equals"];
  assert.ok(equals, "the layout ships its own markup for offer-equals");
  assert.doesNotMatch(equals, /data-lead/);
  assert.doesNotMatch(equals, /data-primary/);
});

test("offer layouts allow no UR3, RV9 or PA11, and allow UR2 only where options stand side by side", () => {
  const side = new Set(["tiers", "comparison-table", "monthly-yearly"]);
  for (const l of pieceOf("offer").layouts.slice(1)) {
    const listed = (l.expected?.hint ?? []).map((h) => h.rule);
    assert.deepEqual(listed.filter((r) => ["UR3", "RV9", "PA11"].includes(r)), [], `offer ${l.id}`);
    if (!side.has(l.id)) assert.ok(!listed.includes("UR2"), `offer ${l.id} lists UR2`);
  }
});

test("offer on-request, single-plan, usage-slider and service-bundle list no expected hints", () => {
  for (const id of ["on-request", "single-plan", "usage-slider", "service-bundle"]) {
    const l = pieceOf("offer").layouts.find((x) => x.id === id);
    assert.deepEqual(l.expected?.hint ?? [], [], `offer ${id}`);
    assert.deepEqual(l.expected?.fail ?? [], [], `offer ${id}`);
  }
});

test("each tier after the first reads as one sentence with the line before it: what it adds opens in lower case", async () => {
  const copy = await catalogCopy(pieceOf("offer"));
  for (const t of [2, 3, 4]) {
    assert.match(copy[`tier-${t}-plus`], /, and$/);
    assert.match(copy[`tier-${t}-adds`], /^[a-z]/, `tier-${t}-adds`);
  }
});

test("offer monthly-yearly names the plan it recommends in words, beside its one main action", async () => {
  const period = pieceOf("offer").layouts.find((l) => l.id === "monthly-yearly");
  const lead = period.html.match(/<li class="offer-period__plan[^"]*">[\s\S]*?<\/li>/)[0];
  assert.match(lead, /\{\{period-lead\}\}/);
  assert.match(lead, /data-primary/);
  assert.equal((await catalogCopy(pieceOf("offer")))["period-lead"], "What most riders choose");
});

// --- pages ---

let n = 0;
async function layoutPage(id, layout, { look = "Swiss", theme = "light", script = true } = {}) {
  const item = pieceOf(id);
  const l = item.layouts.find((x) => x.id === layout);
  const scripts = script ? await itemScripts(layoutDeps(l)) : [];
  const html = await barePage({ item, layout, look: await presetLook(look), theme, rel: "./", scripts });
  const file = join(dir, `${id}--${layout}--${(n += 1)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

// A layout's page for a variant: the variant's markup for that layout, the variant copy over the catalog copy, and
// the default, layout and variant CSS in that order.
const COPY = YAML.parse(await readFile(fileURLToPath(new URL("./fixtures/components/copy.yaml", import.meta.url)), "utf8"));
async function variantPage(id, layout, variant) {
  const item = pieceOf(id);
  const l = item.layouts.find((x) => x.id === layout);
  const v = item.variants.find((x) => x.id === variant);
  const look = await presetLook("Swiss");
  const problems = [];
  const copy = { ...(await catalogCopy(item)), ...(COPY[id].variants?.[variant] ?? {}) };
  const body = await fillSlots(l.variantHtml[variant] ?? l.html, copy, item, problems);
  assert.deepEqual(problems, []);
  const css = withDeps(layoutDeps(l)).map((e) => e.css);
  const html = pageHtml({ title: `${id} ${layout} ${variant}`, attrs: { "data-theme": "light" }, styles: [fontCss("./"), look.css, ...css, item.css, l.css, v.css], body: `<main>\n<h1 class="fixture-title">${id}</h1>\n${body}\n</main>`, scripts: [] });
  const file = join(dir, `${id}--${layout}--${variant}--${(n += 1)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

// These pages are read under reduced motion unless a test asks otherwise.
const open = (url, options) => openPage(url, { reducedMotion: "reduce", ...options });

// Every visible piece of text, picture or drawing that intersects the first view, read at rest: none may be
// transparent or hidden. Text kept for assistive technology only (a 1 px clipped box) is left out, and so is a
// copy an element draws for show only (aria-hidden, like the segmented control's text on its plate).
const hiddenInFirstView = (page) =>
  page.evaluate(() => {
    const out = [];
    const vh = innerHeight;
    for (const el of document.querySelectorAll("section[data-piece] *")) {
      if (el.closest("[aria-hidden='true'][inert]")) continue;
      const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) || ["IMG", "svg", "VIDEO"].includes(el.tagName);
      if (!own) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1 || r.bottom <= 0 || r.top >= vh) continue;
      for (let a = el; a && a !== document.body; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (Number(s.opacity) === 0 || s.visibility !== "visible") {
          out.push(`${el.tagName.toLowerCase()} ${el.className?.baseVal ?? el.className} "${el.textContent.trim().slice(0, 30)}"`);
          break;
        }
      }
    }
    return out;
  });

for (const [id, ids] of Object.entries(LAYOUTS)) {
  for (const layout of ids.slice(1)) {
    for (const [width, js] of [[1440, true], [390, true], [1440, false]]) {
      test(`${id} ${layout}: at ${width} ${js ? "with" : "without"} its script it renders with no error and nothing hidden in the first view`, { skip: noBrowser }, async () => {
        const { context, page, errors } = await open(await layoutPage(id, layout, { script: js }), { width, js });
        try {
          assert.deepEqual(errors, []);
          assert.deepEqual(await hiddenInFirstView(page), []);
          // Nothing runs out of the band sideways.
          const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.ok(over <= 0, `the page scrolls sideways by ${over} px`);
        } finally {
          await context.close();
        }
      });
    }
  }
}

for (const [id, layout, variant] of [["offer", "comparison-table", "offer-equals"], ["testimonial", "single-quote", "testimonial-punch"]]) {
  test(`${id} ${layout} with ${variant}: the layout's own markup for the variant renders with no error and nothing hidden`, { skip: noBrowser }, async () => {
    for (const width of [1440, 390]) {
      const { context, page, errors } = await open(await variantPage(id, layout, variant), { width });
      try {
        assert.deepEqual(errors, []);
        assert.deepEqual(await hiddenInFirstView(page), []);
        if (variant === "offer-equals") assert.equal(await page.locator("[data-primary]").count(), 0);
        if (variant === "testimonial-punch") assert.equal(await page.locator("h2 .testimonial__last").count(), 1);
      } finally {
        await context.close();
      }
    }
  });
}

// --- behavior ---

test("offer usage-slider: the range reads the total aloud and shows it, the bikes it buys follow, from the value the page starts with", { skip: noBrowser }, async () => {
  const bikes = (page) => page.evaluate(() => getComputedStyle(document.querySelector(".offer-usage__meter > [data-element=\"range\"]")).counterReset);
  const nojs = await open(await layoutPage("offer", "usage-slider", { script: false }), { js: false });
  try {
    assert.match(await bikes(nojs.page), /offer-usage-bikes 12\b/);
    assert.equal(await nojs.page.locator(".offer-usage__meter output").innerText(), "$108 a month");
    assert.equal(await nojs.page.locator(".offer-usage__meter input").getAttribute("aria-valuetext"), "$108 a month");
  } finally {
    await nojs.context.close();
  }
  const { context, page, errors } = await open(await layoutPage("offer", "usage-slider"));
  try {
    const slider = page.getByRole("slider", { name: "Monthly bill, at $9 a bike" });
    assert.equal(await slider.count(), 1);
    assert.equal(await slider.getAttribute("aria-valuetext"), "$108 a month");
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    assert.match(await bikes(page), /offer-usage-bikes 14\b/);
    assert.equal(await slider.getAttribute("aria-valuetext"), "$126 a month");
    assert.equal(await page.locator(".offer-usage__meter output").innerText(), "$126 a month");
    assert.match(await page.locator(".offer-usage__rate").innerText(), /\$9 a bike each month/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

// What is where: the layouts that share the default's two columns are planned apart.
test("offer anatomy: the single plan's year runs across under its price, the steps of on request run across above the statement, the bundle slip leads on the start side", { skip: noBrowser }, async () => {
  const boxes = async (layout, selectors) => {
    const { context, page } = await open(await layoutPage("offer", layout));
    try {
      return await page.evaluate((sels) => sels.map((s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect().toJSON())), selectors);
    } finally {
      await context.close();
    }
  };
  const [visits, [price]] = await boxes("single-plan", [".offer-year__visit", ".offer-year__statement [data-element=\"price\"]"]);
  assert.equal(visits.length, 4);
  assert.equal(new Set(visits.map((v) => Math.round(v.top))).size, 1, "the four visits share one line");
  assert.ok(visits[0].top >= price.bottom, "the year runs under the price");
  assert.ok(price.width > 600, "the price statement runs across the band");
  const [steps, [statement]] = await boxes("on-request", [".offer-request__steps li", ".offer-request__statement"]);
  assert.ok(statement, "on request has a statement apart from its heading");
  assert.equal(new Set(steps.map((v) => Math.round(v.top))).size, 1, "the three steps share one line");
  assert.ok(steps[0].bottom <= statement.top, "the steps stand above the statement");
  const [[slip], [head]] = await boxes("service-bundle", [".offer-bundle__slip", ".offer-bundle__head"]);
  assert.ok(slip.right <= head.left, "the slip stands on the start side, the heading beside it");
});

test("offer comparison-table: on a phone, where the table scrolls in its box, the recommended column and its one main action are in view, unfaded", { skip: noBrowser }, async () => {
  for (const look of ["Swiss", "Brut"]) {
    const { context, page } = await open(await layoutPage("offer", "comparison-table", { look }), { width: 390 });
    try {
      const read = await page.evaluate(() => {
        const box = document.querySelector('[data-element="table"] > [data-part="scroll"]').getBoundingClientRect();
        const fade = parseFloat(getComputedStyle(document.querySelector('[data-element="table"]')).fontSize) * 2.5;
        const action = document.querySelector("[data-primary]").getBoundingClientRect();
        const lead = document.querySelector("thead th[data-lead]").getBoundingClientRect();
        return { scrolls: document.querySelector('[data-part="scroll"]').scrollWidth > box.width, end: Math.round(box.right - fade), action: Math.round(action.right), lead: Math.round(lead.right) };
      });
      assert.ok(read.scrolls, `${look}: the table scrolls in its box at 390`);
      assert.ok(read.action <= read.end, `${look}: the main action ends at ${read.action}, past the fade at ${read.end}`);
      assert.ok(read.lead <= read.end, `${look}: the recommended head ends at ${read.lead}, past the fade at ${read.end}`);
    } finally {
      await context.close();
    }
  }
});

test("offer monthly-yearly: the period switch is a named radio group and shows one price per plan, with no script", { skip: noBrowser }, async () => {
  const { context, page } = await open(await layoutPage("offer", "monthly-yearly", { script: false }), { js: false });
  try {
    const group = page.getByRole("group", { name: "Pay for care" });
    assert.equal(await group.count(), 1);
    const shown = () => page.locator("[data-period]:visible").evaluateAll((els) => els.map((e) => e.dataset.period));
    assert.deepEqual(await shown(), ["monthly", "monthly"]);
    await page.getByRole("radio", { name: /Yearly/ }).check();
    assert.deepEqual(await shown(), ["yearly", "yearly"]);
    // Each shown price reads as a sentence: amount and what it covers.
    assert.match(await page.locator("[data-period=yearly]").first().innerText(), /\$\s*\d+.*a year/s);
  } finally {
    await context.close();
  }
});

test("testimonial star-rating: the score is said in words with its source, the drawn stars are hidden from assistive technology", { skip: noBrowser }, async () => {
  const { context, page } = await open(await layoutPage("testimonial", "star-rating"));
  try {
    assert.match(await page.locator(".testimonial-stars__score").innerText(), /4\.8 out of 5/);
    assert.equal(await page.locator(".testimonial-stars__drawn").getAttribute("aria-hidden"), "true");
    assert.match(await page.locator(".testimonial-stars__source").innerText(), /from/i);
  } finally {
    await context.close();
  }
});

test("testimonial carousel: the testimonials are the slides of the carousel element, with its controls under the script", { skip: noBrowser }, async () => {
  const { context, page } = await open(await layoutPage("testimonial", "carousel"));
  try {
    assert.equal(await page.locator('[data-element="carousel"] [data-part="slide"]').count(), 4);
    assert.equal(await page.locator('[data-element="carousel"] [data-part="controls"]').isVisible(), true);
  } finally {
    await context.close();
  }
});

// --- add ---

test("add --layout brings the CSS and the scripts of the elements the layout is made of", async () => {
  const cwd = await mkdtemp(join(dir, "add-"));
  await writeFile(join(cwd, "LAZULI.md"), await lazuliMdFor("Atelier"));
  const r = await add({ piece: "offer", layout: "usage-slider", inline: true, cwd });
  assert.match(r.markup, /\[data-element="range"\]/);
  assert.match(r.markup, /<script>[\s\S]*data-element="range"/);
  const plain = await add({ piece: "offer", inline: true, cwd });
  assert.doesNotMatch(plain.markup, /<script>/);
  const files = await add({ piece: "testimonial", layout: "carousel", cwd });
  assert.deepEqual(files.stylesheets, ["lazuli/tokens.css", "lazuli/icon-button.css", "lazuli/carousel.css", "lazuli/testimonial.css"]);
  assert.ok(files.scripts.includes("lazuli/carousel.js"));
});

// --- the defaults on Swiss ---

for (const id of ["offer", "testimonial"]) {
  test(`${id}: the default passes check-design on Swiss at 1440 with only its listed hints`, { skip: noBrowser, timeout: 300000 }, async () => {
    const r = await defaultOnSwiss(dir, pieceOf(id));
    assert.deepEqual(r.fails, []);
    assert.deepEqual(r.unchecked, []);
    assert.deepEqual(r.unlisted, []);
  });
}

// The features and bento sections: what each layout is made of and lists (static), the manifests and their
// hypotheses, the bento's one moving tile at most (8.4 marker 10), a render of every layout in a real browser (no
// console error, nothing hidden at rest in the first view, every data-element a loaded element, complete with
// JavaScript off, nothing running off the side), the moving tile standing still under reduced motion, the long
// fixture copy at 390, and each default through check-design on Swiss at 1440.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { add } from "../src/commands/add.mjs";
import { KIT_COMPONENTS_DIR, colorLiterals, fontNames, lookTokenDeclarations, rawLiterals, withDeps } from "../src/components/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";
import { copyFonts, loadItems } from "../scripts/look-pages.mjs";
import { noBrowser } from "./helpers/browser.mjs";
import { dataElements, defaultOnSwiss, open, pagesIn } from "./helpers/sections.mjs";

const FIX = fileURLToPath(new URL("./fixtures/components/", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-features-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const byElement = new Map(elements.map((e) => [e.id, e]));
const features = pieces.find((p) => p.id === "features");
const bento = pieces.find((p) => p.id === "bento");

const LAYOUTS = {
  features: ["lead-list", "ruled-list", "alternating", "sequence", "capability-table", "in-depth", "sticky-index", "fact-grid"],
  bento: ["schedule-led", "picture-led", "figure-led", "quote-led", "center-column"],
};
const ELEMENTS = {
  features: {
    "lead-list": ["button", "definition-list"],
    "ruled-list": ["button"],
    alternating: ["button", "image-frame"],
    sequence: ["button", "timeline-item"],
    "capability-table": ["button", "table"],
    "in-depth": ["button", "image-frame", "definition-list"],
    "sticky-index": ["button", "toc"],
    "fact-grid": ["button"],
  },
  bento: {
    "schedule-led": ["button", "definition-list", "stat", "quote"],
    "picture-led": ["button", "image-frame", "stat", "quote"],
    "figure-led": ["button", "number-ticker", "quote", "definition-list"],
    "quote-led": ["button", "quote", "stat"],
    "center-column": ["button", "image-frame", "stat", "quote", "definition-list"],
  },
};
// Elements that move on their own, with no one acting on them: at most one tile of a bento holds one.
const SELF_MOVING = new Set(["number-ticker", "marquee", "carousel", "word-swap", "typewriter", "scramble", "sheen", "aurora", "beam-lines", "split-reveal", "scroll-reveal", "parallax-layer", "spotlight-surface", "live-dot", "loader", "thinking", "skeleton"]);

const topLevel = (list) => {
  const out = [""];
  let depth = 0;
  for (const c of list) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) out.push("");
    else out[out.length - 1] += c;
  }
  return out;
};
const selectorsOf = (css) => (css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@[a-z-]+[^{]*\{/g, "").match(/[^{}]+(?=\{)/g) ?? []).flatMap(topLevel).map((x) => x.trim()).filter(Boolean);

test("features and bento load, each with its hypothesis row and the full manifest", async () => {
  assert.ok(features, "features loads");
  assert.ok(bento, "bento loads");
  const rows = parseHypotheses(await readFile(join(KIT_COMPONENTS_DIR, "HYPOTHESES.md"), "utf8"), { idRe: /^CH\d{1,3}$/ });
  assert.equal(features.hypothesis, "CH13");
  assert.equal(bento.hypothesis, "CH14");
  for (const p of [features, bento]) {
    const row = rows.get(p.hypothesis);
    assert.ok(row, `${p.id}: ${p.hypothesis} has a row`);
    assert.equal(row.limit, "none: an effect is validated by people, never by a measurer");
    assert.ok(p.effect.length > 40 && !/\b(proves?|guarantees?|always)\b/i.test(p.effect), `${p.id}: the effect is a hypothesis, never a claim`);
    assert.ok(p.rules.includes("UR3"), `${p.id}: one block leads, so UR3 is its rule`);
  }
});

for (const [name, item] of [["features", () => features], ["bento", () => bento]]) {
  test(`${name} lists its layouts, the strongest first, each with the elements it is made of, scoped CSS and no variant`, () => {
    const p = item();
    assert.deepEqual(p.layouts.map((l) => l.id), LAYOUTS[name]);
    assert.equal(p.layouts[0].html, p.html);
    assert.equal(p.layouts[0].css, p.css);
    for (const l of p.layouts) {
      assert.deepEqual(l.variants, [], `${l.id} variants`);
      assert.deepEqual(l.elements, ELEMENTS[name][l.id] ?? [], `${l.id} elements`);
      const used = new Set(withDeps(l.uses).map((e) => e.id));
      for (const e of dataElements(l.html)) assert.ok(used.has(e), `${l.id}: data-element ${e} is not a listed element`);
      for (const e of l.elements) assert.ok(dataElements(l.html).includes(e), `${l.id}: lists ${e} but the markup holds none`);
      if (l === p.layouts[0]) continue;
      assert.match(l.html.trim(), new RegExp(`^<!--[\\s\\S]*?-->\\s*<section data-piece="${name}" data-layout="${l.id}"`), `${l.id} markup root`);
      for (const s of selectorsOf(l.css)) assert.ok(s.includes(`[data-layout="${l.id}"]`), `${l.id}: the selector ${s} is not scoped to the layout`);
    }
    // The default's own classes never reach into a layout: every default selector is the section root or a class
    // of the default.
    for (const s of selectorsOf(p.css)) assert.match(s, new RegExp(`^section\\[data-piece="${name}"\\]|^\\.${name}__`), `${name}.css: ${s}`);
  });

  test(`${name}: the default keeps no expected list, and no layout hint copies another's reason or lists CR7 or CR8`, () => {
    const p = item();
    assert.equal(p.layouts[0].expected, undefined);
    const reasons = [...p.expected.hint.map((h) => h.reason)];
    for (const l of p.layouts.slice(1)) {
      for (const h of l.expected?.hint ?? []) {
        assert.ok(!["CR7", "CR8"].includes(h.rule), `${l.id} lists ${h.rule}`);
        reasons.push(h.reason);
      }
    }
    assert.ok(reasons.every((r) => r.length > 40));
    assert.equal(new Set(reasons).size, reasons.length, "a hint reason copied from another");
  });

  test(`${name}: every slot of every layout has catalog copy, and every picture is a drawing beside it`, async () => {
    const p = item();
    const copy = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
    for (const l of p.layouts) {
      for (const [, slot] of l.html.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) {
        assert.ok(copy[slot] !== undefined, `${l.id}: catalog.yaml has no ${slot}`);
        if (slot.endsWith("-src")) assert.match(String(copy[slot]), /^catalog\/[a-z0-9-]+\.svg$/, `${l.id}: ${slot}`);
      }
    }
    // No lorem and no placeholder words in the copy.
    assert.doesNotMatch(JSON.stringify(copy), /lorem|ipsum|placeholder|feature (one|two|three)/i);
  });
}

test("features and bento: the default CSS reads only tokens, like every layout (no color, font, radius, shadow or duration literal) and sets no look token", () => {
  for (const p of [features, bento]) {
    assert.deepEqual(colorLiterals(p.css), [], p.id);
    assert.deepEqual(fontNames(p.css), [], p.id);
    assert.deepEqual(rawLiterals(p.css), { radius: [], shadow: [], duration: [] }, p.id);
    assert.deepEqual(lookTokenDeclarations(p.css), [], p.id);
  }
});

test("features: no layout is three equal cards of an icon, a heading and two lines", () => {
  for (const l of features.layouts) {
    assert.ok(!dataElements(l.html).includes("feature-icon"), `${l.id} uses a placeholder icon`);
    assert.ok(!dataElements(l.html).includes("card"), `${l.id} is built of cards`);
  }
  // The sequence is the one numbered layout: its steps are an order, so the numbers say something.
  // The sticky index's list is the toc element's own list of links, left out here.
  for (const l of features.layouts.filter((x) => x.id !== "sequence")) assert.doesNotMatch(l.html.replace(/<nav data-element="toc"[\s\S]*?<\/nav>/, ""), /<ol\b/, `${l.id} numbers what is no sequence`);
  assert.match(features.layouts.find((l) => l.id === "sequence").html, /<ol\b/);
});

test("bento: at most one tile moves, through an element, and the bento CSS animates nothing itself (8.4 marker 10)", () => {
  for (const l of bento.layouts) {
    const moving = dataElements(l.html).filter((e) => SELF_MOVING.has(e));
    const count = moving.reduce((n, e) => n + (l.html.match(new RegExp(`data-element="${e}"`, "g")) ?? []).length, 0);
    assert.ok(count <= 1, `${l.id}: ${count} tiles move on their own`);
    assert.doesNotMatch(l.css, /animation|@keyframes/, `${l.id} animates in its own CSS`);
    // The image frames are mounted still: no reveal form.
    assert.doesNotMatch(l.html, /data-element="image-frame" data-form="reveal"/, `${l.id}`);
  }
  assert.equal(dataElements(bento.html).filter((e) => SELF_MOVING.has(e)).length, 0, "the default moves nothing on its own");
  assert.ok(byElement.get("number-ticker").motion);
});

test("bento: every layout holds real content, a figure with its source, a quote and a short list, and the picture-led and center-column layouts a picture", () => {
  for (const l of bento.layouts) {
    assert.match(l.html, /\{\{[a-z0-9-]*source[a-z0-9-]*\}\}/, `${l.id}: a figure carries its source`);
    assert.match(l.html, /data-element="quote"/, `${l.id}: a quote`);
    // Only the layouts a picture leads carry one: elsewhere a picture would outweigh the one action (RV9) and the lead.
    if (["picture-led", "center-column"].includes(l.id)) assert.match(l.html, /<img /, `${l.id}: a picture`);
    else assert.doesNotMatch(l.html, /<img /, `${l.id}: no picture`);
    assert.match(l.html, /<(ul|dl)\b|data-element="definition-list"/, `${l.id}: a short list`);
    // One tile leads: the markup names it.
    assert.equal((l.html.match(/data-lead/g) ?? []).length, 1, `${l.id}: one tile is the lead`);
  }
});

test("add gives a bento layout made of elements with their CSS, the runtime and their scripts", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-add-bento-"));
  try {
    await cp(join(FIX, "LAZULI.md"), join(cwd, "LAZULI.md"));
    const r = await add({ piece: "bento", layout: "figure-led", look: "Brut", cwd });
    assert.ok(r.stylesheets.includes("lazuli/number-ticker.css"), r.stylesheets.join(", "));
    assert.equal(r.stylesheets.at(-1), "lazuli/bento.css");
    assert.ok(r.scripts.includes("lazuli/number-ticker.js"), r.scripts.join(", "));
    const t = await add({ piece: "features", layout: "capability-table", look: "Brut", inline: true, cwd });
    assert.match(t.markup, /\[data-element="table"\]/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

// --- In a browser ---------------------------------------------------------------------------------------

await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));

const pageFor = pagesIn(dir);

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const hiddenAtRest = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.querySelector("section[data-piece]");
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.tagName === "IMG";
      if (!own || el.closest("dialog")) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.push(`${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
    }
    return out;
  });

for (const [name, item] of [["features", () => features], ["bento", () => bento]]) {
  for (const layoutId of LAYOUTS[name]) {
    test(`${name} ${layoutId}: renders with no error, nothing hidden at rest, only loaded elements, complete with no script, at 1440 and 390`, { skip: noBrowser, timeout: 120000 }, async () => {
      const url = await pageFor(item(), layoutId);
      for (const [width, js] of [[1440, true], [1440, false], [390, true]]) {
        const { context, page, errors } = await open(url, { js, width, height: width === 390 ? 844 : 900 });
        try {
          assert.deepEqual(errors, [], `errors with js ${js} at ${width}`);
          assert.deepEqual(await hiddenAtRest(page), [], `hidden at rest with js ${js} at ${width}`);
          const marked = await page.evaluate(() => [...new Set([...document.querySelectorAll("[data-element]")].map((e) => e.dataset.element))]);
          for (const e of marked) assert.ok(loaded.has(e), `${e} is a loaded element`);
          assert.ok((await sideways(page)) <= 0, `nothing runs off the side at ${width}`);
        } finally {
          await context.close();
        }
      }
    });
  }
}

test("bento figure led: the figure the page opens on is the final one, and under reduced motion it never counts", { skip: noBrowser, timeout: 60000 }, async () => {
  const copy = YAML.parse(await readFile(join(bento.dir, "catalog.yaml"), "utf8"));
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const { context, page } = await open(await pageFor(bento, "figure-led"), { reducedMotion });
    try {
      const value = page.locator('[data-element="number-ticker"] > [data-part="value"]');
      assert.equal((await value.innerText()).trim(), String(copy["ticker-value"]));
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(400);
      if (reducedMotion === "reduce") assert.equal(await page.locator('[data-element="number-ticker"]').getAttribute("data-state"), null);
    } finally {
      await context.close();
    }
  }
});

test("features sticky index: the index stays in view while the features scroll past it at 1440", { skip: noBrowser, timeout: 60000 }, async () => {
  const { context, page } = await open(await pageFor(features, "sticky-index"));
  try {
    const top = () => page.evaluate(() => document.querySelector('[data-element="toc"]').getBoundingClientRect().top);
    const section = await page.evaluate(() => document.querySelector("section[data-piece]").getBoundingClientRect().top + scrollY);
    await page.evaluate((y) => scrollTo(0, y + 900), section);
    await page.waitForTimeout(200);
    const t = await top();
    assert.ok(t >= 0 && t < 200, `the index sits at ${t}px from the top of the view`);
  } finally {
    await context.close();
  }
});

// The long copy of copy.yaml (features-layouts, bento-layouts) over the catalog copy, at 390 px.
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
for (const [name, item] of [["features", () => features], ["bento", () => bento]]) {
  test(`${name}: every layout holds the long fixture copy at 390 with nothing running off the side`, { skip: noBrowser, timeout: 180000 }, async () => {
    const p = item();
    const long = longCopy[`${name}-layouts`]?.en;
    assert.ok(long && Object.keys(long).length > 0, `copy.yaml has ${name}-layouts`);
    const tmp = await mkdtemp(join(dir, `${name}-long-`));
    await cp(p.dir, tmp, { recursive: true });
    const catalog = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
    await writeFile(join(tmp, "catalog.yaml"), YAML.stringify({ ...catalog, ...long }));
    for (const l of p.layouts) {
      const url = await pageFor({ ...p, dir: tmp }, l.id, { theme: "dark", look: "Brut" });
      const { context, page, errors } = await open(url, { width: 390, height: 844 });
      try {
        assert.deepEqual(errors, [], l.id);
        const wide = await sideways(page);
        assert.ok(wide <= 0, `${l.id}: ${wide}px run off the side at 390`);
      } finally {
        await context.close();
      }
    }
  });
}

// Each default through check-design on Swiss at 1440: no fail, only the listed hints.
for (const [name, item] of [["features", () => features], ["bento", () => bento]]) {
  test(`${name}: the default passes check-design on Swiss at 1440 with only its listed hints`, { skip: noBrowser, timeout: 300000 }, async () => {
    const r = await defaultOnSwiss(dir, item());
    assert.deepEqual(r.fails, []);
    assert.deepEqual(r.unchecked, []);
    assert.deepEqual(r.unlisted, []);
  });
}

// --- The band's lead and its one action ------------------------------------------------------------------

test("features and bento: a layout whose first view holds no picture lists no RV9 or PA11, and the quote lead lists no UR3", () => {
  for (const p of [features, bento]) {
    for (const l of p.layouts) {
      const rules = (l.expected?.hint ?? []).map((h) => h.rule);
      if (!/<img /.test(l.html)) for (const r of ["RV9", "PA11"]) assert.ok(!rules.includes(r), `${p.id} ${l.id} lists ${r} with no picture to lead`);
    }
  }
  for (const id of ["quote-led"]) assert.ok(!(bento.layouts.find((l) => l.id === id).expected?.hint ?? []).some((h) => h.rule === "UR3"), `${id} lists UR3`);
});

test("features sticky index: the index is one flat list", () => {
  const nav = features.layouts.find((l) => l.id === "sticky-index").html.match(/<nav data-element="toc"[\s\S]*?<\/nav>/)[0];
  assert.equal((nav.match(/<ol\b/g) ?? []).length, 1);
});

test("features: the lead feature carries a real example in a definition list, and the default names the element", () => {
  const lead = features.html.match(/<article class="features__lead"[\s\S]*?<\/article>/)[0];
  assert.match(lead, /data-element="definition-list"/);
  assert.ok(features.layouts[0].elements.includes("definition-list"));
});

for (const [name, item] of [["features", () => features], ["bento", () => bento]]) {
  test(`${name}: on every layout the one action's label keeps to one line at 1440 and 390`, { skip: noBrowser, timeout: 180000 }, async () => {
    for (const l of item().layouts) {
      const url = await pageFor(item(), l.id, { look: "Atelier" });
      for (const width of [1440, 390]) {
        const { context, page } = await open(url, { width, height: width === 390 ? 844 : 900 });
        try {
          const lines = await page.evaluate(() => {
            const label = document.querySelector('[data-primary] [data-part="label"]');
            const range = document.createRange();
            range.selectNodeContents(label);
            return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
          });
          assert.equal(lines, 1, `${l.id} at ${width}: the label runs to ${lines} lines`);
        } finally {
          await context.close();
        }
      }
    }
  });
}

test("bento figure led: a figure of six characters, 12,400, keeps to one line inside its tile at 1440, 768 and 390", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const look of ["Swiss", "Atelier", "Brut", "Kinetic"]) {
    const url = await pageFor(bento, "figure-led", { look, swap: [[">1,860<", ">12,400<"]] });
    for (const width of [1440, 768, 390]) {
      const { context, page } = await open(url, { width, height: width === 390 ? 844 : 900, js: false });
      try {
        const r = await page.evaluate(() => {
          const tile = document.querySelector(".bento-figure__lead");
          const value = tile.querySelector('[data-part="value"]');
          const s = getComputedStyle(tile);
          const b = tile.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(value);
          const rects = [...range.getClientRects()].filter((q) => q.width > 0);
          return {
            text: value.textContent,
            lines: new Set(rects.map((q) => Math.round(q.top))).size,
            right: Math.max(...rects.map((q) => q.right)),
            edge: b.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight),
          };
        });
        assert.equal(r.text, "12,400", `${look} ${width}: the swapped figure`);
        assert.equal(r.lines, 1, `${look} ${width}: 12,400 runs on ${r.lines} lines`);
        assert.ok(r.right <= r.edge + 0.5, `${look} ${width}: 12,400 ends ${Math.round(r.right - r.edge)}px past its tile`);
      } finally {
        await context.close();
      }
    }
  }
});

test("bento figure led: the figure is set well above the headline and stays on one line at 1440 and 390", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const look of ["Swiss", "Atelier"]) {
    const url = await pageFor(bento, "figure-led", { look });
    for (const width of [1440, 390]) {
      const { context, page } = await open(url, { width, height: width === 390 ? 844 : 900 });
      try {
        const [fig, head] = await page.evaluate(() => [document.querySelector('[data-element="number-ticker"] > [data-part="value"]'), document.querySelector(".bento__title")].map((e) => parseFloat(getComputedStyle(e).fontSize)));
        assert.ok(fig >= 2 * head, `${look} ${width}: the figure is ${fig}px, the headline ${head}px`);
        const lines = await page.evaluate(() => {
          const range = document.createRange();
          range.selectNodeContents(document.querySelector('[data-element="number-ticker"] > [data-part="value"]'));
          return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
        });
        assert.equal(lines, 1, `${look} ${width}: the figure runs on ${lines} lines`);
      } finally {
        await context.close();
      }
    }
  }
});

for (const [name, item, sel] of [["features", () => features, ".features__title"], ["bento", () => bento, ".bento__title"]]) {
test(`${name}: the quieter headline still reads as text, at 7:1 or more against the paper, on Atelier and Brut, light and dark`, { skip: noBrowser, timeout: 120000 }, async () => {
  for (const look of ["Atelier", "Brut"]) {
    for (const theme of ["light", "dark"]) {
      const { context, page } = await open(await pageFor(item(), item().layouts[0].id, { look, theme }));
      try {
        const ratio = await page.evaluate((sel) => {
          const rgb = (css) => {
            const c = document.createElement("canvas").getContext("2d");
            c.fillStyle = css;
            c.fillRect(0, 0, 1, 1);
            return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
          };
          const lum = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
          const title = document.querySelector(sel);
          let bg = title;
          while (bg && getComputedStyle(bg).backgroundColor.replace(/\s/g, "").match(/rgba\(0,0,0,0\)|transparent/)) bg = bg.parentElement;
          const a = lum(rgb(getComputedStyle(title).color));
          const b = lum(rgb(getComputedStyle(bg ?? document.body).backgroundColor));
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        }, sel);
        assert.ok(ratio >= 7, `${look} ${theme}: ${ratio.toFixed(2)}:1`);
      } finally {
        await context.close();
      }
    }
  }
});
}

test("features: the capability table and sticky index headlines take a plain type step at every width, and the lead's text keeps to the kit measure", async () => {
  const dir = join(KIT_COMPONENTS_DIR, "features");
  // The desktop size and the phone size of each headline.
  for (const [id, expected] of [["capability-table", 2], ["sticky-index", 2]]) {
    const css = await readFile(join(dir, "layouts", `${id}.css`), "utf8");
    const sizes = [...css.matchAll(/__title\s*\{[^}]*?font-size:\s*([^;]+);/g)].map((m) => m[1].trim());
    assert.ok(sizes.length >= expected, `${id}: ${sizes.length} headline sizes read, ${expected} expected`);
    for (const s of sizes) assert.match(s, /^var\(--ft-t\d\)$/, `${id}: a headline is set at ${s}`);
  }
  const base = await readFile(join(dir, "features.css"), "utf8");
  for (const cls of ["features__lead-detail", "features__lead-more"]) {
    const rule = base.match(new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`))[1];
    assert.match(rule, /max-width:\s*var\(--lz-measure\)/, `${cls} keeps to the kit measure`);
  }
});

test("features capability table and sticky index: the headline leads, so neither lists UR3", () => {
  for (const id of ["capability-table", "sticky-index"]) {
    assert.ok(!(features.layouts.find((l) => l.id === id).expected?.hint ?? []).some((h) => h.rule === "UR3"), `${id} lists UR3`);
  }
});

test("features lead list: at 1440 the lead's specifics keep each term and detail to one line, and the lead reaches the list's last row", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const look of ["Atelier", "Brut"]) {
    const { context, page } = await open(await pageFor(features, "lead-list", { look }));
    try {
      const { wraps, gap } = await page.evaluate(() => {
        const lines = (el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
        };
        const lead = document.querySelector(".features__lead");
        const wraps = [...lead.querySelectorAll("dt, dd")].filter((e) => lines(e) > 1).map((e) => e.textContent);
        const last = [...lead.children].at(-1).getBoundingClientRect().bottom;
        const lastRow = [...document.querySelectorAll(".features__item")].at(-1).getBoundingClientRect().top;
        return { wraps, gap: Math.round(lastRow - last) };
      });
      assert.deepEqual(wraps, [], `${look}: wraps`);
      assert.ok(gap <= 0, `${look}: the lead ends ${gap}px above the list's last row`);
    } finally {
      await context.close();
    }
  }
});

test("bento figure led and quote led: two anatomies", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const look of ["Atelier", "Brut"]) {
    for (const id of ["figure-led", "quote-led"]) {
      const { context, page } = await open(await pageFor(bento, id, { look }));
      try {
        const r = await page.evaluate(() => {
          const box = (e) => e.getBoundingClientRect();
          const frame = box(document.querySelector(".bento__frame"));
          const L = box(document.querySelector("[data-lead]"));
          const others = [...document.querySelectorAll(".bento__tile")].filter((t) => !t.hasAttribute("data-lead")).map(box);
          const beside = others.filter((b) => b.left >= L.right - 1 && b.top >= L.top - 1 && b.bottom <= L.bottom + 1).length;
          const strip = others.some((b) => b.top >= L.bottom - 1 && b.width >= frame.width - 2);
          return { beside, strip };
        });
        if (id === "figure-led") assert.ok(r.beside >= 2, `${look} ${id}: the figure leads down the left with tiles stacked beside it (${r.beside})`);
        else assert.ok(r.strip, `${look} ${id}: a full-width strip under the quote`);
      } finally {
        await context.close();
      }
    }
  }
});

// The empty space is read between the children of each tile, top edge to first child, child to child and last child to
// the bottom edge, so a gap opened inside a tile by its own alignment shows as well as one left under its content.
test("bento: on every layout no tile opens an empty run of more than 4rem between its contents at 1440", { skip: noBrowser, timeout: 180000 }, async () => {
  for (const look of ["Atelier", "Brut"]) {
    for (const l of bento.layouts) {
      const { context, page } = await open(await pageFor(bento, l.id, { look }));
      try {
        const runs = await page.evaluate(() => {
          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
          return [...document.querySelectorAll(".bento__tile")].map((t) => {
            const s = getComputedStyle(t);
            const b = t.getBoundingClientRect();
            const top = b.top + parseFloat(s.borderTopWidth) + parseFloat(s.paddingTop);
            const bottom = b.bottom - parseFloat(s.borderBottomWidth) - parseFloat(s.paddingBottom);
            const kids = [...t.children].map((k) => k.getBoundingClientRect()).filter((k) => k.height > 0).sort((a, c) => a.top - c.top);
            let reach = top, run = 0;
            for (const k of kids) { run = Math.max(run, k.top - reach); reach = Math.max(reach, k.bottom); }
            run = Math.max(run, bottom - reach);
            return { name: t.className, run: Math.round(run), max: Math.round(4 * rem) };
          });
        });
        for (const r of runs) assert.ok(r.run <= r.max, `${look} ${l.id}: ${r.name} opens ${r.run}px of empty space between its contents`);
      } finally {
        await context.close();
      }
    }
  }
});

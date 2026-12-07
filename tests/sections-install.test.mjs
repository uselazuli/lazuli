// The install, changelog and ai-demo sections: what each layout is made of and lists (static), the effect rows, a
// render of every layout in a real browser (no console error, nothing hidden at rest in the first view, every
// data-element a loaded element, complete with JavaScript off, nothing running off the side at 1440 and 390, no inner
// heading set larger than the section heading), what each section must hold (install: a real install command and a
// package snippet in code blocks set in the code font, and the next step named; changelog: every date a time
// element, every change said for the person; ai-demo: sources shown as links, no typing loop, the thinking line
// still under reduced motion, the decision a form that posts with no script), the long fixture copy at 390, the
// default of each section through check-design on Swiss at 1440.
// Every listed hint showing on some look and width is read by scripts/visual-check.mjs --hints.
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
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-install-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p?.layouts.find((l) => l.id === id);
const SECTIONS = ["install", "changelog", "ai-demo"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
const catalogOf = async (id) => YAML.parse(await readFile(join(section(id).dir, "catalog.yaml"), "utf8"));

const LAYOUTS = {
  install: ["default", "command-first", "managers"],
  changelog: ["default", "timeline", "release", "compact"],
  "ai-demo": ["default", "working", "approval"],
};
const ELEMENTS = {
  install: {
    default: ["definition-list", "code-block", "link"],
    "command-first": ["code-block", "link"],
    managers: ["tabs", "code-block", "link"],
  },
  changelog: {
    default: ["tag", "link"],
    timeline: ["timeline-item", "link"],
    release: ["link"],
    compact: ["table", "tag"],
  },
  "ai-demo": {
    default: ["chat-bubble", "tool-call", "source-chip", "link"],
    working: ["model-picker", "chat-bubble", "thinking", "tool-call", "source-chip"],
    approval: ["chat-bubble", "source-chip", "approval-card"],
  },
};
// "a" or "an" before the section name, as it is read aloud.
const article = (id) => (/^[aeiou]/.test(id) ? "an" : "a");
const HYPOTHESIS = { install: "CH18", changelog: "CH19", "ai-demo": "CH20" };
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
const fill = (html, copy) => html.replace(/\{\{([a-z0-9-]+)\}\}/g, (_, s) => String(copy[s] ?? ""));
const codesOf = (html) => [...html.matchAll(/<code>([\s\S]*?)<\/code>/g)].map((m) => m[1]);

test("the three sections load with the effect, the hypothesis row and the default first with no hints of its own rules", async () => {
  const rows = await readFile(join(KIT_COMPONENTS_DIR, "HYPOTHESES.md"), "utf8");
  for (const id of SECTIONS) {
    const p = section(id);
    assert.ok(p, `${id} loads`);
    assert.equal(p.hypothesis, HYPOTHESIS[id]);
    assert.match(rows, new RegExp(`^\\| ${HYPOTHESIS[id]} \\| ${id}: `, "m"), `${id} row`);
    assert.deepEqual(p.expected.fail, [], `${id} expected fail`);
    for (const h of p.expected.hint) {
      // A rhythm hint (UR5, UR6) is scoped to the widths where the band's beat count differs from the map, and says why.
      if (["UR5", "UR6"].includes(h.rule) && h.widths) {
        assert.match(h.reason, /the map is one per page and the band.s beat count changes with width/, `${id}: ${h.rule}`);
        continue;
      }
      // The one own-rule hint allowed: TR1 scoped to the phone width, its reason quoting the reading there.
      if (p.rules.includes(h.rule)) {
        assert.equal(h.rule, "TR1", `${id}: ${h.rule} is a rule of the section`);
        assert.deepEqual(h.widths, [390], `${id}: TR1 is listed only at 390`);
        assert.match(h.reason, /^at 390 .*\d+(\.\d+)? characters per line over \d+ lines/, `${id}: TR1 quotes its reading`);
        continue;
      }
      assert.equal(h.widths, undefined, `${id}: ${h.rule} covers every width`);
      assert.equal(h.reason, `${h.rule} is not ${article(id)} ${id} rule; it reads the first view of a fixture page that holds only this band`, `${id}: ${h.rule}`);
    }
    assert.equal(p.layouts[0].expected, undefined, `${id} default`);
    assert.deepEqual(p.variants, [], `${id} has no break variant`);
  }
});

test("the three sections read only the look tokens: no color, font, radius, shadow or duration literal, and set no look token", () => {
  for (const id of SECTIONS) {
    assert.ok(section(id), `${id} loads`);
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
    assert.ok(p, `${id} loads`);
    assert.deepEqual(p.layouts.map((l) => l.id), LAYOUTS[id]);
    for (const l of p.layouts) {
      assert.deepEqual(l.variants, [], `${id} ${l.id} variants`);
      assert.deepEqual(l.elements, ELEMENTS[id][l.id], `${id} ${l.id} elements`);
      const used = new Set(withDeps(l.uses).map((e) => e.id));
      for (const e of dataElements(l.html)) assert.ok(used.has(e), `${id} ${l.id}: data-element ${e} is not a listed element`);
      for (const e of l.elements) assert.ok(dataElements(l.html).includes(e), `${id} ${l.id}: lists ${e} but the markup holds none`);
      if (l.id === "default") continue;
      assert.match(l.html.trim(), new RegExp(`^<!--[\\s\\S]*?-->\\s*<section data-piece="${id}" data-layout="${l.id}"`), `${id} ${l.id} markup root`);
      const selectors = noComments(l.css).replace(/@[a-z-]+[^{]*\{/g, "").match(/[^{}]+(?=\{)/g) ?? [];
      for (const s of selectors.flatMap(splitSelectors).map((x) => x.trim()).filter(Boolean)) {
        assert.ok(s.includes(`[data-layout="${l.id}"]`), `${id} ${l.id}: the selector ${s} is not scoped to the layout`);
      }
    }
  });

  test(`every slot of every ${id} layout has catalog copy, and each layout is named by its one h2`, async () => {
    const p = section(id);
    assert.ok(p, `${id} loads`);
    const copy = await catalogOf(id);
    for (const l of p.layouts) {
      for (const [, slot] of l.html.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) assert.ok(copy[slot] !== undefined, `${id} ${l.id}: catalog.yaml has no ${slot}`);
      assert.doesNotMatch(l.html, /<h1[\s>]/, `${id} ${l.id}: a section inside a page holds no h1`);
      const h2 = [...l.html.matchAll(/<h2\b[^>]*\bid="(\{\{[a-z0-9-]+\}\})"/g)];
      assert.equal(h2.length, 1, `${id} ${l.id}: one h2`);
      assert.match(l.html, new RegExp(`<section [^>]*aria-labelledby="${h2[0][1].replace(/[{}]/g, "\\$&")}"`), `${id} ${l.id}: the section is named by its h2`);
    }
  });
}

test("install: every layout shows a real install command and a package snippet in code blocks, and names the next step", async () => {
  const p = section("install");
  assert.ok(p, "install loads");
  const copy = await catalogOf("install");
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    const codes = codesOf(html);
    assert.ok(codes.some((c) => /^(npm install|pnpm add|yarn add) pagefold$/.test(c)), `${l.id}: an install command`);
    assert.ok(html.includes('data-element="code-block"'), `${l.id}: the code sits in a code block`);
    const commandAt = html.search(/(npm install|pnpm add|yarn add) pagefold/);
    const after = html.slice(commandAt);
    assert.match(after, /<a [^>]*href="#[a-z][^"]*"/, `${l.id}: a next step after the command`);
  }
  // The package snippet: the code that uses the package, or the lines it leaves in package.json.
  const snippet = (l) => codesOf(fill(layout(p, l).html, copy)).join("\n");
  assert.match(snippet("default"), /import \{ fold \} from &quot;pagefold&quot;|import \{ fold \} from "pagefold"/, "default: the code that uses it");
  assert.match(snippet("command-first"), /"pagefold": "\^\d+\.\d+\.\d+"/, "command-first: the package.json lines");
  // The package manager is a choice through tabs where there is more than one.
  assert.match(layout(p, "default").html, /data-element="code-block" data-form="tabs"/, "default: npm and pnpm as tabs");
  assert.match(layout(p, "managers").html, /data-element="tabs"/, "managers: one tab per manager");
  assert.deepEqual(["pick-1-code", "pick-2-code", "pick-3-code"].map((s) => copy[s].split(" ")[0]), ["npm", "pnpm", "yarn"]);
  // Valid JSON, so a person can paste it.
  assert.doesNotThrow(() => JSON.parse(copy["package-code"]));
});

test("changelog: every date is a time element with a machine date, and every change is said for the person, not as build jargon", async () => {
  const p = section("changelog");
  assert.ok(p, "changelog loads");
  const copy = await catalogOf("changelog");
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    const times = [...html.matchAll(/<time [^>]*datetime="([^"]*)"[^>]*>([^<]+)<\/time>/g)];
    assert.ok(times.length >= 1, `${l.id}: dates in time elements`);
    for (const [, iso, words] of times) {
      assert.match(iso, /^\d{4}-\d{2}(-\d{2})?$/, `${l.id}: ${words} has a machine date`);
      assert.doesNotMatch(words, /^\d{4}-\d{2}/, `${l.id}: ${words} is written in words`);
    }
  }
  const words = Object.values(copy).join("\n");
  assert.doesNotMatch(words, /\b(refactor\w*|bump\w*|deps|dependenc\w*|PR #?\d+|merged?|ticket|chore|regression|endpoint|API)\b/i, "no build jargon");
  // Three or more releases on every layout but the one release in depth.
  for (const l of ["default", "timeline", "compact"]) assert.ok(fill(layout(p, l).html, copy).match(/<time /g).length >= 3, `${l}: several releases`);
  assert.match(layout(p, "timeline").html, /<ol [^>]*>\s*<li><div data-element="timeline-item"/, "timeline: timeline items in an ordered list");
  // A version cell sorts by a number that keeps release order, so 4.9 sorts before 4.10.
  const versions = [...fill(layout(p, "compact").html, copy).matchAll(/<td data-type="number" data-value="([^"]*)">([^<]+)<\/td>/g)];
  assert.ok(versions.length >= 3, "compact: version cells sort as numbers");
  for (const [, key, shown] of versions) {
    const [major, minor] = shown.split(".").map(Number);
    assert.equal(Number(key), major * 1000 + minor, `compact: ${shown} sorts by ${major * 1000 + minor}`);
  }
});

test("ai-demo: every layout shows its sources as links, never types itself out, and the default holds no moving line", async () => {
  const p = section("ai-demo");
  assert.ok(p, "ai-demo loads");
  const copy = await catalogOf("ai-demo");
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    const sources = [...html.matchAll(/<a data-element="(?:source-chip|link)"[^>]*href="(https:\/\/[^"]+)"/g)];
    assert.ok(sources.length >= 1, `${l.id}: sources shown as links`);
    assert.doesNotMatch(l.html, /data-element="(typewriter|scramble|word-swap)"/, `${l.id}: no typing effect`);
    assert.match(l.html, /data-element="chat-bubble"/, `${l.id}: the exchange is in chat bubbles`);
  }
  assert.doesNotMatch(layout(p, "default").html, /data-element="thinking"/, "the default shows the finished exchange, no moving line");
  assert.match(layout(p, "approval").html, /<form data-element="approval-card"[^>]*method="post"[^>]*action="\{\{[a-z-]+\}\}"/, "the decision posts with no script");
  assert.match(layout(p, "approval").html, /<h3 data-part="title"/, "the card's question sits under the section heading");
});

// --- In a browser ---------------------------------------------------------------------------------------

const pageFor = pagesIn(dir);

// Every element in the first view that holds text, hidden by opacity, visibility or display. Left out: what an
// element hides by design until a person asks (a closed disclosure, a tab not chosen, a select's options, the
// copy button's done word and value, a busy mark).
const hiddenAtRest = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.querySelector("section[data-piece]");
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.tagName === "IMG";
      if (!own) continue;
      if (el.closest('[data-part="busy"], [data-part="done"], [data-part="value"], [hidden], option, select')) continue;
      const closed = el.closest("details:not([open])");
      if (closed && !el.closest("summary")) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.push(`${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
    }
    return out;
  });

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Font sizes of the section heading and of every other heading in the section.
const headingSizes = (page) =>
  page.evaluate(() => {
    const root = document.querySelector("section[data-piece]");
    const main = document.getElementById(root.getAttribute("aria-labelledby"));
    const size = (e) => parseFloat(getComputedStyle(e).fontSize);
    return { main: size(main), others: [...root.querySelectorAll("h2, h3, h4")].filter((h) => h !== main).map((h) => ({ text: h.textContent.trim().slice(0, 30), size: size(h) })) };
  });

for (const id of SECTIONS) {
  for (const layoutId of LAYOUTS[id]) {
    test(`${id} ${layoutId}: renders with no error, nothing hidden at rest, only loaded elements, complete with no script, at 1440 and 390`, { skip: noBrowser, timeout: 120000 }, async () => {
      const p = section(id);
      assert.ok(layout(p, layoutId), `${id} ${layoutId} exists`);
      const url = await pageFor(p, layoutId);
      for (const width of [1440, 390]) {
        for (const js of [true, false]) {
          const { context, page, errors } = await open(url, { width, height: width === 390 ? 844 : 900, js });
          try {
            assert.deepEqual(errors, [], `errors at ${width} with js ${js}`);
            assert.deepEqual(await hiddenAtRest(page), [], `hidden at rest at ${width} with js ${js}`);
            const marked = await page.evaluate(() => [...new Set([...document.querySelectorAll("[data-element]")].map((e) => e.dataset.element))]);
            for (const e of marked) assert.ok(loaded.has(e), `${e} is a loaded element`);
            assert.ok((await sideways(page)) <= 0, `nothing runs off the side at ${width} with js ${js}`);
            const { main, others } = await headingSizes(page);
            assert.deepEqual(others.filter((h) => h.size > main), [], `no heading set larger than the section heading at ${width} with js ${js}`);
          } finally {
            await context.close();
          }
        }
      }
    });
  }
}

test("install: every line of code is set in the look's code font", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const l of LAYOUTS.install) {
    const { context, page } = await open(await pageFor(section("install"), l), { width: 1440 });
    try {
      const fonts = await page.evaluate(() => {
        const code = getComputedStyle(document.documentElement).getPropertyValue("--lz-font-code").trim();
        const probe = document.createElement("span");
        probe.style.fontFamily = code;
        document.body.append(probe);
        const want = getComputedStyle(probe).fontFamily;
        probe.remove();
        return { want, got: [...document.querySelectorAll("section[data-piece] pre code")].map((c) => getComputedStyle(c).fontFamily) };
      });
      assert.ok(fonts.got.length > 0, l);
      for (const f of fonts.got) assert.equal(f, fonts.want, l);
    } finally {
      await context.close();
    }
  }
});

test("ai-demo working: the thinking line stands still with reduced motion, and stops on its own without it", { skip: noBrowser, timeout: 60000 }, async () => {
  const url = await pageFor(section("ai-demo"), "working");
  const still = await open(url, { width: 1440, reducedMotion: "reduce" });
  try {
    assert.equal(await still.page.evaluate(() => document.querySelector('[data-element="thinking"]').hasAttribute("data-moving")), false, "still with reduced motion");
    assert.equal(await still.page.evaluate(() => document.querySelector('[data-element="thinking"]').getAnimations({ subtree: true }).filter((a) => a.playState === "running").length), 0);
  } finally {
    await still.context.close();
  }
  const moving = await open(url, { width: 1440 });
  try {
    await moving.page.waitForFunction(() => !document.querySelector('[data-element="thinking"]').hasAttribute("data-moving"), null, { timeout: 8000 });
  } finally {
    await moving.context.close();
  }
});

test("ai-demo approval: the decision posts its choice with no script", { skip: noBrowser, timeout: 60000 }, async () => {
  const { context, page } = await open(await pageFor(section("ai-demo"), "approval"), { width: 1440, js: false });
  try {
    await page.locator('[data-element="approval-card"] button[type="submit"]').last().click();
    await page.waitForURL(/#hold$|decision=hold/);
  } finally {
    await context.close();
  }
});

// The long copy of copy.yaml (<section>-layouts) over the catalog copy, at 390 px: nothing runs off the side.
for (const id of SECTIONS) {
  test(`${id}: every layout holds the long fixture copy at 390 with nothing running off the side`, { skip: noBrowser, timeout: 180000 }, async () => {
    const p = section(id);
    assert.ok(p, `${id} loads`);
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

// The default of each section through check-design on Swiss at 1440: no fail, no hint but the listed readings.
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

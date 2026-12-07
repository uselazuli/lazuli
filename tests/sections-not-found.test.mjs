// The not-found, legal and auth sections: what each layout is made of and lists (static), the effect rows, a render
// of every layout in a real browser (no console error, nothing hidden at rest in the first view, every data-element a
// loaded element, complete with JavaScript off, nothing running off the side at 1440 and 390), what each section must
// hold (a page that cannot be found says so in words and offers a search and the likeliest destinations; terms show
// the dates of effect and of last change at a readable measure; every sign-in form has real labels, autocomplete
// tokens, errors tied to their fields and a real show-password button, and posts with no script), the long fixture
// copy at 390, and the default of each section through check-design on Swiss at 1440.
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
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-not-found-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p?.layouts.find((l) => l.id === id);
const SECTIONS = ["not-found", "legal", "auth"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
const catalogOf = async (id) => YAML.parse(await readFile(join(section(id).dir, "catalog.yaml"), "utf8"));

const LAYOUTS = {
  "not-found": ["default", "best-guess", "index"],
  legal: ["default", "long-read"],
  auth: ["default", "sign-up", "reset", "one-time-code"],
};
const ELEMENTS = {
  "not-found": {
    default: ["search-field", "button", "list-item", "link"],
    "best-guess": ["card", "search-field", "button", "link"],
    index: ["search-field", "button", "link"],
  },
  legal: {
    default: ["definition-list", "link"],
    "long-read": ["toc", "definition-list", "link"],
  },
  auth: {
    default: ["text-field", "password-field", "checkbox", "button", "link"],
    "sign-up": ["text-field", "password-field", "checkbox", "button", "link"],
    reset: ["text-field", "button", "link"],
    "one-time-code": ["code-input", "button", "link"],
  },
};
// The autocomplete token of every field a layout asks for, in order.
const AUTOCOMPLETE = {
  default: ["username", "current-password"],
  "sign-up": ["name", "username", "new-password"],
  reset: ["email"],
  "one-time-code": ["one-time-code"],
};
// "a" or "an" before the section name, as it is read aloud.
const article = (id) => (/^[aeiou]/.test(id) ? "an" : "a");
const HYPOTHESIS = { "not-found": "CH10", legal: "CH11", auth: "CH12" };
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
      assert.ok(!p.rules.includes(h.rule), `${id}: ${h.rule} is a rule of the section`);
      assert.equal(h.reason, `${h.rule} is not ${article(id)} ${id} rule; it reads the first view of a fixture page that holds only this band`, `${id}: ${h.rule}`);
    }
    assert.equal(p.layouts[0].expected, undefined, `${id} default`);
    assert.deepEqual(p.variants, [], `${id} has no break variant`);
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

  test(`every slot of every ${id} layout has catalog copy, and each layout holds one h1`, async () => {
    const p = section(id);
    assert.ok(p, `${id} loads`);
    const copy = await catalogOf(id);
    for (const l of p.layouts) {
      for (const [, slot] of l.html.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) assert.ok(copy[slot] !== undefined, `${id} ${l.id}: catalog.yaml has no ${slot}`);
      assert.equal(l.html.match(/<h1[\s>]/g)?.length, 1, `${id} ${l.id}: one h1`);
    }
  });
}

test("not-found: every layout says what happened in words, never a bare 404 as the lead, and offers a search and the likeliest destinations", async () => {
  const p = section("not-found");
  assert.ok(p, "not-found loads");
  const copy = await catalogOf("not-found");
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, "").trim();
    assert.doesNotMatch(h1, /\b404\b|^error\b|^oops/i, `${l.id}: the heading is words, not a code`);
    assert.ok(h1.split(/\s+/).length >= 4, `${l.id}: the heading says what happened`);
    assert.match(html, /<form [^>]*action="[^"]+"[^>]*method="get"[^>]*>[\s\S]*?data-element="search-field"[\s\S]*?name="q"/, `${l.id}: a search that works with no script`);
    const destinations = [...html.matchAll(/<a [^>]*href="#[a-z][^"]*"/g)].length;
    assert.ok(destinations >= 4, `${l.id}: the likeliest destinations (${destinations} links)`);
    assert.doesNotMatch(l.html, /<img\b/, `${l.id}: no illustration`);
  }
  // The kit has no glyph for a loan or an event, so the destinations carry no icon rather than a wrong one.
  assert.doesNotMatch(layout(p, "default").html, /data-element="feature-icon"/, "no icon that does not match its destination");
});

test("legal: every layout shows the date of effect and the date of last change, and the long read holds a table of contents to its clauses", async () => {
  const p = section("legal");
  assert.ok(p, "legal loads");
  for (const l of p.layouts) {
    assert.match(l.html, /<time [^>]*datetime="\{\{effective-iso\}\}"[^>]*>\{\{effective\}\}<\/time>/, `${l.id} date of effect`);
    assert.match(l.html, /<time [^>]*datetime="\{\{changed-iso\}\}"[^>]*>\{\{changed\}\}<\/time>/, `${l.id} date of last change`);
  }
  const summary = layout(p, "default").html;
  assert.ok(summary.indexOf("{{summary-title}}") > 0 && summary.indexOf("{{summary-title}}") < summary.indexOf("{{clause-1}}"), "the plain summary comes before the full terms");
  const long = layout(p, "long-read").html;
  assert.match(long, /data-element="toc"/);
  // Every clause of the default can be cited by its own address, like those of the long read.
  const clauses = [...summary.matchAll(/<(h3|h4)\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(clauses.length >= 5, `the default has its clauses (${clauses.length})`);
  for (const c of clauses) assert.match(c, /\bid="\{\{[a-z0-9-]+\}\}"/, `a clause heading with no id: ${c}`);
  for (const [, target] of long.matchAll(/href="#\{\{(target-\d)\}\}"/g)) assert.match(long, new RegExp(`id="\\{\\{${target}\\}\\}"`), `${target} has a clause`);
});

test("auth: every layout is a form that posts with no script, every field has a real label and its autocomplete token, every message is tied to its field", async () => {
  const p = section("auth");
  assert.ok(p, "auth loads");
  for (const l of p.layouts) {
    assert.match(l.html, /<form [^>]*action="\{\{[a-z-]+\}\}"[^>]*method="post"/, `${l.id}: posts with no script`);
    assert.match(l.html, /<button type="submit" data-element="button"/, `${l.id}: a real submit button`);
    const inputs = [...l.html.matchAll(/<input [^>]*>/g)].map((m) => m[0]).filter((i) => !/type="(checkbox|hidden)"/.test(i));
    assert.deepEqual(inputs.map((i) => i.match(/autocomplete="([^"]+)"/)?.[1]), AUTOCOMPLETE[l.id], `${l.id} autocomplete`);
    for (const input of inputs) {
      const id = input.match(/ id="([^"]+)"/)[1];
      assert.match(l.html, new RegExp(`<label [^>]*for="${id.replace(/[{}]/g, "\\$&")}"`), `${l.id}: ${id} has a label`);
      assert.match(input, /\bname="[a-z-]+"/, `${l.id}: ${id} is sent`);
      assert.match(input, /\brequired\b/, `${l.id}: ${id} is required`);
      const described = input.match(/aria-describedby="([^"]+)"/)[1].split(/\s+/);
      for (const d of described) assert.match(l.html, new RegExp(`id="${d.replace(/[{}]/g, "\\$&")}"`), `${l.id}: ${d} exists`);
    }
    for (const reveal of l.html.match(/<button [^>]*data-part="reveal"[^>]*>/g) ?? []) assert.match(reveal, /^<button type="button"/, `${l.id}: the show-password toggle is a real button`);
    assert.doesNotMatch(l.html, /google|apple|facebook|github|microsoft|continue with/i, `${l.id}: no social-login wall`);
  }
  assert.ok(layout(p, "default").html.includes('data-element="password-field"'), "the default signs in with a password");
  // The show-password button is named by aria-label and shows an icon only: the section never restyles its case.
  assert.doesNotMatch([p.css, ...p.layouts.map((l) => l.css ?? "")].join("\n"), /\[data-part="reveal"\]/, "no rule on the show-password button");
  // The sign-up lede sits at the same step as the sign-in lede.
  const step = (css, cls) => css.match(new RegExp(String.raw`\.${cls} \{[^}]*font-size: ([^;]+);`))?.[1];
  assert.ok(step(p.css, "auth__lede"), "the sign-in lede has a size");
  assert.equal(step(layout(p, "sign-up").css, "auth-join__lede"), step(p.css, "auth__lede"), "the sign-up lede at the sign-in step");
});

// --- In a browser ---------------------------------------------------------------------------------------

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
            // Every label of a field is in sight, never only a placeholder.
            const unseen = await page.evaluate(() => [...document.querySelectorAll("section[data-piece] input:not([type=hidden])")].filter((i) => ![...i.labels].some((l) => l.checkVisibility() && l.getBoundingClientRect().width > 0)).map((i) => i.id));
            assert.deepEqual(unseen, [], `labels in sight at ${width} with js ${js}`);
          } finally {
            await context.close();
          }
        }
      }
    });
  }
}

test("legal: every paragraph of every layout keeps a readable measure at 1440", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const l of LAYOUTS.legal) {
    const { context, page } = await open(await pageFor(section("legal"), l), { width: 1440 });
    try {
      // About 90 characters at most: a line no wider than 45 em of its own text.
      const wide = await page.evaluate(() => [...document.querySelectorAll("section[data-piece] p, section[data-piece] li")].filter((e) => e.getBoundingClientRect().width > 45 * parseFloat(getComputedStyle(e).fontSize)).map((e) => e.textContent.trim().slice(0, 40)));
      assert.deepEqual(wide, [], l);
    } finally {
      await context.close();
    }
  }
});

test("legal long-read: the table of contents stays in sight while the terms scroll at 1440", { skip: noBrowser, timeout: 60000 }, async () => {
  const { context, page } = await open(await pageFor(section("legal"), "long-read"), { width: 1440, height: 700 });
  try {
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const top = await page.evaluate(() => document.querySelector('[data-element="toc"]').getBoundingClientRect().top);
    assert.ok(top >= 0 && top < 700, `the table of contents is in the view at the end of the terms (${top})`);
  } finally {
    await context.close();
  }
});

for (const layoutId of LAYOUTS.auth) {
  test(`auth ${layoutId}: sending the empty form marks each field invalid and shows its error, tied to it`, { skip: noBrowser, timeout: 60000 }, async () => {
    const { context, page, errors } = await open(await pageFor(section("auth"), layoutId), { width: 1440 });
    try {
      await page.locator('section[data-piece] button[type="submit"]').first().click();
      const fields = await page.evaluate(() =>
        [...document.querySelectorAll("section[data-piece] input[required]:not([type=checkbox])")].map((i) => {
          const msg = document.getElementById(i.getAttribute("aria-describedby").split(/\s+/)[0]);
          return { id: i.id, invalid: i.getAttribute("aria-invalid"), state: msg?.dataset.state, text: msg?.textContent.trim(), error: msg?.dataset.error };
        }),
      );
      assert.ok(fields.length > 0);
      for (const f of fields) {
        assert.equal(f.invalid, "true", `${f.id} aria-invalid`);
        assert.equal(f.state, "invalid", `${f.id} message state`);
        assert.equal(f.text, f.error, `${f.id} shows its own error`);
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("auth: the show-password toggle is a button that shows the password and says so", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const layoutId of ["default", "sign-up"]) {
    const { context, page } = await open(await pageFor(section("auth"), layoutId), { width: 1440 });
    try {
      const input = page.locator('[data-element="password-field"] input');
      await input.fill("tea leaves at dawn");
      await page.locator('[data-element="password-field"] button[data-part="reveal"]').click();
      assert.equal(await input.getAttribute("type"), "text", layoutId);
      assert.equal(await page.locator('[data-element="password-field"] button[data-part="reveal"]').getAttribute("aria-pressed"), "true", layoutId);
    } finally {
      await context.close();
    }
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

// Every auth layout sits in the middle of the band at 1440, as the not-found and legal sheets do: the space left
// beside the form is the same on both sides.
test("auth: every layout is centered in the band at 1440", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const layoutId of LAYOUTS.auth) {
    const { context, page } = await open(await pageFor(section("auth"), layoutId), { width: 1440 });
    try {
      const gaps = await page.evaluate(() => {
        const root = document.querySelector("section[data-piece]");
        const sheet = root.firstElementChild;
        const kids = [...sheet.children].map((k) => k.getBoundingClientRect()).filter((r) => r.width > 0);
        const s = getComputedStyle(root);
        const box = root.getBoundingClientRect();
        const inner = { left: box.left + parseFloat(s.paddingLeft), right: box.right - parseFloat(s.paddingRight) };
        return { left: Math.min(...kids.map((r) => r.left)) - inner.left, right: inner.right - Math.max(...kids.map((r) => r.right)) };
      });
      assert.ok(Math.abs(gaps.left - gaps.right) <= 24, `${layoutId}: ${Math.round(gaps.left)} px on the left, ${Math.round(gaps.right)} px on the right`);
    } finally {
      await context.close();
    }
  }
});

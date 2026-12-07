// The team, about and story sections: what each layout is made of and lists (static), the effect rows, a render of
// every layout in a real browser (no console error, nothing hidden at rest in the first view, every data-element a
// loaded element, complete with JavaScript off, nothing running off the side at 1440 and 390, no inner heading set
// larger than the section heading), what each section must hold (team: every person named with a real role and a
// line on what they do for the visitor, the default never a grid of faces with social links, and every layout
// holding no person, one person and three hundred people at 1440 and 390; about: the manifesto as numbered
// statements in large type that neither tilts nor moves, the founder's note dated and signed, each value beside its
// evidence and source; story: every date a time element, the timeline item in three anatomies, the years across at
// 1440 falling into one column at 390), the long fixture copy at 390, the default of each section through
// check-design on Swiss at 1440.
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
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-team-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p?.layouts.find((l) => l.id === id);
const SECTIONS = ["team", "about", "story"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
const catalogOf = async (id) => YAML.parse(await readFile(join(section(id).dir, "catalog.yaml"), "utf8"));

const LAYOUTS = {
  team: ["default", "group-portrait", "directory", "on-duty", "lead"],
  about: ["default", "manifesto", "founder-note", "evidence", "then-and-now"],
  story: ["default", "years-across", "chapters", "keyed-drawing"],
};
const ELEMENTS = {
  team: {
    default: ["avatar", "link"],
    "group-portrait": ["image-frame"],
    directory: ["table", "link"],
    "on-duty": ["avatar"],
    lead: ["image-frame", "avatar", "quote"],
  },
  about: {
    default: ["image-frame", "definition-list", "link"],
    manifesto: [],
    "founder-note": ["avatar"],
    evidence: ["link"],
    "then-and-now": [],
  },
  story: {
    default: ["timeline-item", "image-frame"],
    "years-across": ["timeline-item"],
    chapters: ["timeline-item", "image-frame"],
    "keyed-drawing": ["image-frame"],
  },
};
const HYPOTHESIS = { team: "CH24", about: "CH25", story: "CH26" };
// "a" or "an" before the section name, as it is read aloud.
const article = (id) => (/^[aeiou]/.test(id) ? "an" : "a");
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
const fill = (html, copy) => html.replace(/\{\{([a-z0-9-]+)\}\}/g, (_, s) => String(copy[s] ?? ""));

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
    for (const l of p.layouts) {
      for (const h of l.expected?.hint ?? []) assert.ok(!["CR7", "CR8"].includes(h.rule), `${id} ${l.id}: ${h.rule}`);
    }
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
      const h2 = [...l.html.matchAll(/<h2\b[^>]*\bid="([a-z0-9-]+)"/g)];
      assert.equal(h2.length, 1, `${id} ${l.id}: one h2`);
      assert.match(l.html, new RegExp(`<section [^>]*aria-labelledby="${h2[0][1]}"`), `${id} ${l.id}: the section is named by its h2`);
      assert.equal((l.html.match(/<h2[\s>]/g) ?? []).length, 1, `${id} ${l.id}: no other h2`);
    }
  });
}

test("team: every person shown is named with a role and a line on what they do for the visitor, and the default is no grid of faces with social links", async () => {
  const p = section("team");
  assert.ok(p, "team loads");
  const copy = await catalogOf("team");
  for (const l of p.layouts) {
    const people = [...new Set([...l.html.matchAll(/\{\{(person-\d+)-name\}\}/g)].map((m) => m[1]))];
    assert.ok(people.length >= (l.id === "group-portrait" ? 4 : 5), `${l.id}: ${people.length} people`);
    for (const n of people) {
      for (const part of ["role", "does"]) assert.ok(l.html.includes(`{{${n}-${part}}}`), `${l.id}: ${n} has a ${part}`);
      assert.ok(copy[`${n}-does`].split(" ").length >= 6, `${n}: the line on what they do is a sentence`);
      assert.doesNotMatch(copy[`${n}-role`], /\b(ninja|rockstar|guru|wizard|evangelist|hero)\b/i, `${n}: a real role`);
    }
    // The people sit in one list the page can empty or fill.
    assert.equal((l.html.match(/data-people/g) ?? []).length, 1, `${l.id}: one list of people`);
  }
  const def = fill(layout(p, "default").html, copy);
  assert.doesNotMatch(def, /href="https?:\/\//, "the default holds no social links");
  assert.doesNotMatch(def, /data-form="group"/, "the default is no row of stacked faces");
  // The directory: every person in a sortable table, and the way to reach anyone not listed.
  const dirHtml = layout(p, "directory").html;
  assert.match(dirHtml, /data-element="table" data-form="sort"/, "directory: a sortable table");
  assert.match(dirHtml, /<tbody data-people>/, "directory: the rows are the people");
  assert.ok((dirHtml.match(/data-sort[\s>]/g) ?? []).length >= 3, "directory: three or more columns sort");
  // The group portrait names each person by place in the picture.
  assert.match(layout(p, "group-portrait").html, /<ol [^>]*data-people/, "group-portrait: a numbered key");
});

test("about: the manifesto is numbered statements, the founder's note is dated and signed, and each value stands beside its evidence and source", async () => {
  const p = section("about");
  assert.ok(p, "about loads");
  const copy = await catalogOf("about");
  const manifesto = fill(layout(p, "manifesto").html, copy);
  const statements = [...manifesto.matchAll(/<li class="[^"]*__statement">/g)];
  assert.ok(statements.length >= 4, `manifesto: ${statements.length} statements`);
  assert.match(manifesto, /<ol class="[^"]*">\s*<li class="[^"]*__statement">/, "manifesto: an ordered list of statements");
  for (let n = 1; n <= statements.length; n += 1) assert.ok(copy[`statement-${n}`].split(" ").length <= 14, `statement ${n} is short`);
  assert.doesNotMatch(layout(p, "manifesto").css, /rotate|skew|perspective|animation|transition|@keyframes/, "manifesto: no tilt and no motion");
  assert.doesNotMatch(layout(p, "manifesto").html, /data-element="(split-reveal|scroll-reveal|word-swap|typewriter|scramble|marquee)"/, "manifesto: no moving text");
  const note = fill(layout(p, "founder-note").html, copy);
  assert.match(note, /<time datetime="\d{4}-\d{2}-\d{2}">/, "founder-note: dated");
  assert.ok((note.match(/<p class="[^"]*__letter-p">/g) ?? []).length >= 3, "founder-note: a letter of three paragraphs or more");
  assert.match(note, /class="[^"]*__sign"/, "founder-note: signed");
  const evidence = fill(layout(p, "evidence").html, copy);
  const values = (evidence.match(/class="[^"]*__value"/g) ?? []).length;
  assert.ok(values >= 3, `evidence: ${values} values`);
  assert.equal((evidence.match(/class="[^"]*__proof"/g) ?? []).length, values, "evidence: one proof per value");
  assert.equal((evidence.match(/data-element="link"/g) ?? []).length, values, "evidence: one source per value");
  const then = fill(layout(p, "then-and-now").html, copy);
  assert.equal((then.match(/<time datetime="\d{4}">/g) ?? []).length, 2, "then-and-now: the two years in time elements");
});

test("story: every date is a time element with a machine date, and the timeline item carries three anatomies", async () => {
  const p = section("story");
  assert.ok(p, "story loads");
  const copy = await catalogOf("story");
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    const times = [...html.matchAll(/<time [^>]*datetime="([^"]*)"[^>]*>([^<]+)<\/time>/g)];
    assert.ok(times.length >= 5, `${l.id}: ${times.length} dates`);
    for (const [, iso, words] of times) assert.match(iso, /^\d{4}(-\d{2}(-\d{2})?)?$/, `${l.id}: ${words} has a machine date`);
    // No year written outside a time element.
    const bare = html.replace(/<time [^>]*>[^<]*<\/time>/g, "").replace(/<[^>]+>/g, " ");
    assert.doesNotMatch(bare, /\b1[89]\d{2}\b|\b20[0-4]\d\b/, `${l.id}: a year outside a time element`);
  }
  for (const l of ["default", "years-across", "chapters"]) {
    assert.match(layout(p, l).html, /<ol [^>]*>\s*<li[^>]*>\s*<div data-element="timeline-item"/, `${l}: timeline items in an ordered list`);
  }
});

// --- In a browser ---------------------------------------------------------------------------------------

const pageFor = pagesIn(dir);

// Every element in the first view that holds text, hidden by opacity, visibility or display. Left out: what an
// element hides by design until a person asks (a closed disclosure, the busy mark, a status word read only by
// assistive tech).
const hiddenAtRest = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.querySelector("section[data-piece]");
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.tagName === "IMG";
      if (!own) continue;
      if (el.closest('[data-part="busy"], [hidden]')) continue;
      const closed = el.closest("details:not([open])");
      if (closed && !el.closest("summary")) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.push(`${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
    }
    return out;
  });

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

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

// CR9 to CR11: the list of people emptied, cut to one and filled to three hundred, at 1440 and 390.
for (const layoutId of LAYOUTS.team) {
  test(`team ${layoutId}: holds no person, one person and three hundred people at 1440 and 390`, { skip: noBrowser, timeout: 300000 }, async () => {
    const url = await pageFor(section("team"), layoutId);
    for (const count of [0, 1, 300]) {
      for (const width of [1440, 390]) {
        const { context, page, errors } = await open(url, { width, height: width === 390 ? 844 : 900 });
        const at = `${count} people at ${width}`;
        try {
          const state = await page.evaluate((n) => {
            const list = document.querySelector("[data-people]");
            const items = [...list.children];
            for (const item of items.slice(Math.min(n, items.length))) item.remove();
            while (list.children.length < n) list.append(items[list.children.length % items.length].cloneNode(true));
            const root = document.querySelector("section[data-piece]");
            const title = document.getElementById(root.getAttribute("aria-labelledby")).getBoundingClientRect();
            const last = list.lastElementChild?.getBoundingClientRect();
            const r = root.getBoundingClientRect();
            return { items: list.children.length, title: title.width > 0 && title.height > 0, last: last ? last.width > 0 && last.height > 0 && last.bottom <= r.bottom + 1 : null, height: r.height };
          }, count);
          assert.deepEqual(errors, [], at);
          assert.equal(state.items, count, at);
          assert.ok(state.title, `${at}: the heading still shows`);
          assert.ok((await sideways(page)) <= 0, `${at}: nothing runs off the side`);
          if (count > 0) assert.equal(state.last, true, `${at}: the last person is laid out inside the band`);
          if (count === 0) assert.ok(state.height < 2000, `${at}: the band closes up (${state.height}px)`);
        } finally {
          await context.close();
        }
      }
    }
  });
}

test("about manifesto: the statements are set large and neither tilt nor move, with or without reduced motion", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const width of [1440, 768, 390]) {
    const { context, page } = await open(await pageFor(section("about"), "manifesto", { look: "Brut" }), { width });
    try {
      const r = await page.evaluate(() => {
        const items = [...document.querySelectorAll('[class$="__statement"]')];
        const body = parseFloat(getComputedStyle(document.querySelector("section[data-piece]")).fontSize);
        const text = (li) => li.querySelector('[class$="__words"]');
        return {
          ratio: Math.min(...items.map((li) => parseFloat(getComputedStyle(text(li)).fontSize) / body)),
          turned: items.flatMap((li) => [li, ...li.querySelectorAll("*")]).filter((e) => !["none", ""].includes(getComputedStyle(e).transform) || getComputedStyle(e).rotate !== "none").length,
          moving: document.querySelector("section[data-piece]").getAnimations({ subtree: true }).length,
        };
      });
      // The statements lead at every width: twice the text size or more, on the phone too.
      assert.ok(r.ratio >= 2, `${width}: statements at ${r.ratio.toFixed(2)} times the text size`);
      assert.equal(r.turned, 0, `${width}: nothing turned`);
      assert.equal(r.moving, 0, `${width}: nothing moves`);
    } finally {
      await context.close();
    }
  }
});

test("story years-across: the years run across at 1440 and fall into one column at 390", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const width of [1440, 390]) {
    const { context, page } = await open(await pageFor(section("story"), "years-across"), { width, height: width === 390 ? 844 : 900 });
    try {
      const boxes = await page.evaluate(() => [...document.querySelectorAll('[data-element="timeline-item"]')].map((e) => e.getBoundingClientRect()).map((b) => ({ top: b.top, left: b.left })));
      assert.ok(boxes.length >= 5, `${width}: ${boxes.length} items`);
      const pairs = boxes.slice(1).map((b, i) => [boxes[i], b]);
      if (width === 1440) {
        assert.ok(pairs.every(([a, b]) => Math.abs(a.top - b.top) <= 2 && b.left > a.left), `1440: one row, ${JSON.stringify(boxes)}`);
      } else {
        assert.ok(pairs.every(([a, b]) => b.top > a.top && Math.abs(a.left - b.left) <= 2), `390: one column, ${JSON.stringify(boxes)}`);
      }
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

// --- The readings each layout states, its copy and its own numbers ---------------------------------------------

test("a hint a layout lists quotes that layout's own reading, never the section's first-view sentence", () => {
  for (const id of SECTIONS) {
    const generic = (rule) => `${rule} is not ${article(id)} ${id} rule; it reads the first view of a fixture page that holds only this band`;
    for (const l of section(id).layouts) {
      for (const h of l.expected?.hint ?? []) assert.notEqual(h.reason, generic(h.rule), `${id} ${l.id}: ${h.rule} quotes the section's sentence`);
    }
  }
});

test("a state a layout styles is a state its markup holds, and the years across end on the next moment like the other timelines", () => {
  for (const id of SECTIONS) {
    for (const l of section(id).layouts.filter((x) => x.id !== "default")) {
      for (const [, state] of noComments(l.css).matchAll(/\[data-state="([a-z-]+)"\]/g)) {
        assert.match(l.html, new RegExp(`data-state="${state}"`), `${id} ${l.id}: styles the ${state} state its markup never holds`);
      }
    }
  }
  const html = layout(section("story"), "years-across").html;
  assert.match(html, /data-state="upcoming"><p data-part="when"><span data-part="status">\{\{next\}\}<\/span>/, "years-across: the next moment");
});

// Words of five letters or more, lower case, without a possessive.
const longWords = (s) => new Set(s.toLowerCase().replace(/'s\b/g, "").match(/[a-z]{5,}/g) ?? []);
test("story years-across: each short line says something its title does not", async () => {
  const p = section("story");
  const catalog = await catalogOf("story");
  const long = { ...catalog, ...longCopy["story-layouts"].en };
  for (const copy of [catalog, long]) {
    for (const [, n] of layout(p, "years-across").html.matchAll(/\{\{e(\d)-short\}\}/g)) {
      const title = longWords(copy[`e${n}-title`]);
      const shared = [...longWords(copy[`e${n}-short`])].filter((w) => title.has(w));
      assert.deepEqual(shared, [], `e${n}-short repeats its title: ${copy[`e${n}-short`]}`);
    }
  }
});

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
test("team on-duty: the heading names the day once", async () => {
  const catalog = await catalogOf("team");
  for (const copy of [catalog, { ...catalog, ...longCopy["team-layouts"].en }]) {
    const title = fill(layout(section("team"), "on-duty").html, copy).match(/<h2[^>]*>([\s\S]*?)<\/h2>/)[1].replace(/<[^>]+>/g, " ").toLowerCase();
    for (const d of DAYS) assert.ok((title.match(new RegExp(`\\b${d}`, "g")) ?? []).length <= 1, `the heading names ${d} twice: ${title}`);
  }
});

test("team directory: the days sort by the first day of the week someone is in, and the lede counts the rows it shows", async () => {
  const catalog = await catalogOf("team");
  const html = layout(section("team"), "directory").html;
  const rows = [...html.matchAll(/<tr><th scope="row"[^>]*>\{\{(person-\d+)-name\}\}<\/th>[\s\S]*?<\/tr>/g)];
  assert.ok(rows.length >= 5, `${rows.length} rows`);
  for (const [row, n] of rows) {
    const cell = row.match(/<td data-value="\{\{([a-z0-9-]+)\}\}">\{\{[a-z0-9-]+-days\}\}<\/td>/);
    assert.ok(cell, `${n}: the days cell sorts by a data-value`);
    const text = catalog[`${n}-days`].toLowerCase();
    const named = DAYS.findIndex((d) => text.includes(d));
    const first = named >= 0 ? named + 1 : /weekday/.test(text) ? 1 : 0;
    assert.equal(String(catalog[cell[1]]), String(first), `${n}: ${text} starts on day ${first}`);
  }
  const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  for (const lede of [catalog["dir-lede"], longCopy["team-layouts"].en["dir-lede"]]) {
    const said = lede.toLowerCase().match(/\b([a-z-]+|\d+) people\b/);
    assert.ok(said, `the lede says how many people the rows show: ${lede}`);
    assert.ok([WORDS[rows.length], String(rows.length)].includes(said[1]), `the lede counts ${said[1]} people over ${rows.length} rows`);
  }
});

test("team lead: her words are the quote element, its slots her words, name and role, and the reason inside its blockquote", () => {
  const html = layout(section("team"), "lead").html;
  const quote = html.match(/<figure data-element="quote" data-form="pull"[^>]*>([\s\S]*?)<\/figure>/);
  assert.ok(quote, "lead: a pull quote");
  assert.match(quote[1], /^<blockquote data-part="text"><p>\{\{lead-words\}\}<\/p><p class="[^"]*__why">\{\{lead-words-why\}\}<\/p><\/blockquote>/, "the words, then the reason, in the element's blockquote");
  assert.match(quote[1], /<figcaption data-part="source"><span data-part="name">\{\{person-1-name\}\}<\/span> <span data-part="role">\{\{person-1-role\}\}<\/span><\/figcaption>$/, "her name and role as the quote's source");
  assert.equal((html.match(/<blockquote/g) ?? []).length, 1, "no blockquote of the layout's own");
});

test("the three sections set their headings on one clamp of 3vw and their sizes on the scale", () => {
  for (const id of SECTIONS) {
    for (const l of section(id).layouts) {
      const css = noComments(l.css);
      for (const [, vw] of css.matchAll(/font-size:\s*clamp\([^;]*?([\d.]+)vw/g)) assert.equal(vw, "3", `${id} ${l.id}: a heading clamp at ${vw}vw`);
      assert.doesNotMatch(css, /1\.0625rem/, `${id} ${l.id}: a size off the scale`);
    }
  }
});

test("about evidence: the heading stays at least a step over every claim at 1440, 768 and 390", { skip: noBrowser, timeout: 60000 }, async () => {
  const url = await pageFor(section("about"), "evidence", { look: "Atelier" });
  for (const width of [1440, 768, 390]) {
    const { context, page } = await open(url, { width });
    try {
      const r = await page.evaluate(() => {
        const size = (e) => parseFloat(getComputedStyle(e).fontSize);
        return { title: size(document.querySelector('[class$="__title"]')), claims: [...document.querySelectorAll('[class$="__value"]')].map(size) };
      });
      assert.ok(r.claims.length >= 3, `${width}: claims`);
      for (const c of r.claims) assert.ok(r.title > c * 1.1, `${width}: heading ${r.title}px over a claim at ${c}px`);
    } finally {
      await context.close();
    }
  }
});

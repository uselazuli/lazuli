// The newsletter, event and app-download sections: what each layout is made of and lists (static), the effect rows,
// a render of every layout in a real browser (no console error, nothing hidden at rest in the first view, every
// data-element a loaded element, complete with JavaScript off, nothing running off the side at 1440 and 390, no inner
// heading set larger than the section heading), what each section must hold (newsletter: an email field with a real
// label, the email type, autocomplete, an error and a success line, what arrives and how often, a letter already sent,
// no count of readers, a waitlist that says what and when and gives nobody a place in line, the inline form on one
// row; event: when in a time element with its offset and the time zone in words, where, who speaks, what it costs and
// one way to register, the countdown written as a duration that stays still under reduced motion and with no script,
// with the date beside it; app-download: what the app does before the stores, the stores as real links named by the
// store, no store artwork, the code never alone, the phone upright), the long fixture copy at 390, the default of each
// section through check-design on Swiss at 1440.
// Every listed hint showing on some look and width is read by scripts/visual-check.mjs --hints.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import YAML from "yaml";
import { SECTIONS_1_1 } from "../src/commands/add.mjs";
import { KIT_COMPONENTS_DIR, colorLiterals, fontNames, lookTokenDeclarations, rawLiterals, withDeps } from "../src/components/load.mjs";
import { itemScripts, itemElements } from "../src/commands/show-catalog.mjs";
import { barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { dataElements, defaultOnSwiss, open, pagesIn } from "./helpers/sections.mjs";

const FIX = fileURLToPath(new URL("./fixtures/components/", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-newsletter-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p?.layouts.find((l) => l.id === id);
const SECTIONS = ["newsletter", "event", "app-download"];
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
const catalogOf = async (id) => YAML.parse(await readFile(join(section(id).dir, "catalog.yaml"), "utf8"));

const LAYOUTS = {
  newsletter: ["default", "sample-issue", "inline", "waitlist", "archive"],
  event: ["default", "countdown", "ticket"],
  "app-download": ["default", "code", "one-trip"],
};
const ELEMENTS = {
  newsletter: {
    default: ["text-field", "button", "definition-list", "quote"],
    "sample-issue": ["text-field", "button", "definition-list"],
    inline: ["text-field", "button"],
    waitlist: ["text-field", "button", "definition-list"],
    archive: ["text-field", "button", "link"],
  },
  event: {
    default: ["definition-list", "button"],
    countdown: ["definition-list", "button", "countdown"],
    ticket: ["definition-list", "button"],
  },
  "app-download": {
    default: ["device-frame", "button"],
    code: ["button", "link"],
    "one-trip": ["device-frame", "button"],
  },
};
const HYPOTHESIS = { newsletter: "CH37", event: "CH38", "app-download": "CH39" };
const article = (id) => (/^[aeiou]/.test(id) ? "an" : "a");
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
const fill = (html, copy) => html.replace(/\{\{([a-z0-9-]+)\}\}/g, (_, s) => String(copy[s] ?? ""));
const words = (html) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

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
      if (p.rules.includes(h.rule)) {
        assert.equal(h.rule, "TR1", `${id}: ${h.rule} is a rule of the section`);
        assert.deepEqual(h.widths, [390], `${id}: TR1 is listed only at 390`);
        assert.match(h.reason, /^at 390 .*\d+(\.\d+)? characters per line over \d+ lines/, `${id}: TR1 quotes its reading`);
        continue;
      }
      const standard = `${h.rule} is not ${article(id)} ${id} rule; it reads the first view of a fixture page that holds only this band`;
      if (h.reason === standard) {
        assert.equal(h.widths, undefined, `${id}: ${h.rule} covers every width`);
        continue;
      }
      // Any other hint quotes this band's own reading: the measured box or edge, and its number.
      assert.match(h.reason, /[a-z0-9]\.[a-z][\w-]+|\d+ of 900 px/, `${id}: ${h.rule} names what was measured`);
      if (h.widths) assert.ok(h.reason.startsWith(`${h.rule} at ${h.widths.join(" and ")}`), `${id}: ${h.rule} says its widths`);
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

// --- newsletter -------------------------------------------------------------------------------------------------

test("newsletter: every layout posts one email field with a real label, the email type and autocomplete, an error and a success line", async () => {
  const p = section("newsletter");
  assert.ok(p, "newsletter loads");
  const copy = await catalogOf("newsletter");
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    const forms = [...html.matchAll(/<form [^>]*method="post"[^>]*>([\s\S]*?)<\/form>/g)];
    assert.equal(forms.length, 1, `${l.id}: one form that posts`);
    const form = forms[0][1];
    const input = form.match(/<input [^>]*>/g) ?? [];
    assert.equal(input.length, 1, `${l.id}: one field`);
    assert.match(input[0], /type="email"/, `${l.id}: the email type`);
    assert.match(input[0], /autocomplete="email"/, `${l.id}: autocomplete email`);
    assert.match(input[0], /\brequired\b/, `${l.id}: required`);
    const id = input[0].match(/ id="([^"]+)"/)[1];
    const label = form.match(new RegExp(`<label [^>]*for="${id}"[^>]*>([^<]+)</label>`));
    assert.ok(label && label[1].trim().length > 3, `${l.id}: a visible label`);
    const described = input[0].match(/aria-describedby="([^"]+)"/)[1];
    const message = form.match(new RegExp(`<p data-element="field-message"[^>]*id="${described}"[^>]*>`));
    assert.ok(message, `${l.id}: the field message is tied to the field`);
    assert.match(message[0], /data-error="[^"]{20,}"/, `${l.id}: an error that says how to fix it`);
    assert.match(message[0], /data-success="[^"]{20,}"/, `${l.id}: a success line`);
    assert.match(form, /<button type="submit" data-element="button" data-form="solid"[^>]*data-primary/, `${l.id}: one filled button that sends it`);
    assert.doesNotMatch(form, /placeholder="[^ "]/, `${l.id}: no placeholder stands in for the label`);
  }
  // No count of readers anywhere, in the catalog or in the long copy.
  for (const text of [Object.values(copy).join(" "), Object.values(longCopy["newsletter-layouts"]?.en ?? {}).join(" ")]) {
    assert.doesNotMatch(text, /\b[\d,.]+\s*k?\+?\s*(subscribers|readers|people (read|get)|members|signed up)/i, "no count of readers");
  }
});

test("newsletter: the default says what arrives, how often, what it costs and how to stop, and quotes a dated letter already sent", async () => {
  const p = section("newsletter");
  const copy = await catalogOf("newsletter");
  const html = fill(layout(p, "default").html, copy);
  const terms = [...html.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1].toLowerCase());
  for (const t of ["arrives", "often", "costs", "stop"]) assert.ok(terms.some((x) => x.includes(t)), `the terms name ${t}: ${terms}`);
  assert.match(html, /<blockquote data-part="text"><p>[^<]{60,}<\/p><\/blockquote>/, "a line from a letter already sent");
  assert.match(html, /<figcaption[\s\S]*<time datetime="\d{4}-\d{2}-\d{2}">/, "the letter is dated");
  // The promise comes before the field in reading order.
  assert.ok(html.indexOf("newsletter__lede") < html.indexOf("<form"), "the lede comes before the form");
});

test("newsletter: the sample issue sets out a whole letter with its date, the waitlist says what and when with no place in line, the archive dates every letter", async () => {
  const p = section("newsletter");
  const copy = await catalogOf("newsletter");
  const issue = fill(layout(p, "sample-issue").html, copy);
  assert.match(issue, /<article [^>]*>[\s\S]*<time datetime="\d{4}-\d{2}-\d{2}">[\s\S]*<dl data-element="definition-list"[\s\S]*<\/article>/, "sample-issue: a dated letter with its tides");
  assert.match(issue, /class="nl-issue__next">[^<]+<time datetime="\d{4}-\d{2}-\d{2}">/, "sample-issue: the date of the next letter");
  const wait = fill(layout(p, "waitlist").html, copy);
  assert.ok((wait.match(/<time datetime="\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}[+-]\d{2}:\d{2})?">/g) ?? []).length >= 2, "waitlist: when it starts and when booking opens");
  assert.match(wait, /<ol class="nl-wait__steps">\s*<li[^>]*>[\s\S]*?<form /, "waitlist: the form is the first step of an ordered list");
  const waitText = words(wait) + " " + Object.values(longCopy["newsletter-layouts"]?.en ?? {}).join(" ");
  assert.doesNotMatch(waitText, /\b(you are|you're) (number|no\.)\s*\d|\bplace in (the )?(line|queue)\b|\bposition\s*#?\d/i, "waitlist: nobody is told a place in line");
  const archive = fill(layout(p, "archive").html, copy);
  const letters = [...archive.matchAll(/<li class="nl-archive__letter"><time [^>]*datetime="(\d{4}-\d{2}-\d{2})">/g)].map((m) => m[1]);
  assert.equal(letters.length, 5, "archive: five letters");
  assert.deepEqual([...letters].sort().reverse(), letters, "archive: newest first");
});

// --- event ------------------------------------------------------------------------------------------------------

test("event: every layout says what, when with its offset and the time zone in words, where, who speaks and what it costs, with one way to register", async () => {
  const p = section("event");
  assert.ok(p, "event loads");
  const copy = await catalogOf("event");
  assert.match(copy.when, /\d{1,2}:\d{2}/, "when holds the hour");
  assert.match(copy.zone, /^[A-Z][a-z]+( [A-Za-z]+)+$/, `the time zone in words: ${copy.zone}`);
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2}">[^<]+<\/time>, [A-Z][a-z]+ /, `${l.id}: the start with its offset and the zone in words`);
    for (const slot of ["where", "cost"]) assert.ok(html.includes(copy[slot]), `${l.id}: ${slot}`);
    const speakers = ["talk-1-speaker", "talk-2-speaker", "talk-3-speaker", "talk-4-speaker"].filter((s) => html.includes(copy[s]));
    assert.equal(speakers.length, 4, `${l.id}: who speaks`);
    assert.equal((html.match(/data-primary/g) ?? []).length, 1, `${l.id}: one way to register`);
    assert.match(html, /<a data-element="button" data-form="solid" data-size="l" href="[^"]+" data-primary>/, `${l.id}: the way to register is a link`);
  }
});

test("event countdown: the clock is the countdown element in its block form; at rest the date leads and the time left lives only in one as-of phrase, with the words the element needs", async () => {
  const p = section("event");
  const copy = await catalogOf("event");
  const html = fill(layout(p, "countdown").html, copy);
  const found = html.match(/<div class="ev-count__clock" (data-element="countdown" data-form="block" data-size="l"[^>]*)>([\s\S]*?)<\/div>/);
  assert.ok(found, "the clock is the countdown element, block form, size l");
  const clock = found[2];
  assert.match(clock.trim(), /^<p data-part="date"><time datetime="\d{4}-\d{2}-\d{2}T[^"]+">[^<]+<\/time>, [A-Z]/, "the event date leads the clock");
  const text = clock.match(/<p data-part="left">([^<]*)<\/p>/);
  assert.ok(text, "the time left is one plain line, no figure apart from its words");
  assert.equal(text[1], copy["left-asof"], "the line at rest is the as-of phrase, one slot");
  const left = [null, found[1]];
  assert.match(copy["left-asof"], /^On \d{1,2} [A-Z][a-z]+, \d+ days to go$/, `the as-of phrase says the day it was counted and the time left: ${copy["left-asof"]}`);
  assert.match(longCopy["event-layouts"].en["left-asof"], /^On \d{1,2} [A-Z][a-z]+, \d+ days to go/, "the long copy builds the phrase the same way");
  // The Portuguese long copy carries the phrase and every form the script writes, singular and plural, in full.
  const pt = longCopy["event-layouts"]["pt-BR"];
  assert.match(pt["left-asof"], /^Em \d{1,2} de [a-zç]+, faltam \d+ dias/, `the as-of phrase in pt-BR: ${pt["left-asof"]}`);
  for (const [unit, word] of [["days", "Faltam {n} dias"], ["day", "Falta {n} dia"], ["hours", "Faltam {n} horas"], ["hour", "Falta {n} hora"], ["minutes", "Faltam {n} minutos"], ["minute", "Falta {n} minuto"]]) {
    assert.equal(pt[`left-${unit}`], word, `pt-BR left-${unit}`);
  }
  for (const slot of ["left-now", "left-passed"]) assert.ok(pt[slot]?.length > 20, `pt-BR ${slot}`);
  // Every word the script writes comes from the markup, so a translation carries them.
  for (const unit of ["days", "day", "hours", "hour", "minutes", "minute"]) {
    assert.match(left[1], new RegExp(`data-${unit}="[^"]*\\{n\\}[^"]*"`), `the words for ${unit}`);
  }
  assert.match(left[1], /data-starts="\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2}"/, "the start the script counts to");
  assert.match(left[1], /data-ends="\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2}"/, "the end after which it says the day has passed");
  assert.match(left[1], /data-now="[^"]{8,}"/, "the words while it runs");
  assert.match(left[1], /data-passed="[^"]{8,}"/, "the words once it has passed");
  assert.doesNotMatch(clock, /ev-count__figure|ev-count__asof|datetime="P/, "no figure and no second line apart from the phrase");
  const css = noComments(layout(p, "countdown").css);
  assert.doesNotMatch(css, /animation|transition|@keyframes/, "the countdown holds no motion of its own");
});

test("event: the countdown element keeps the time left, so the section has no script of its own and only the countdown layout carries the element", () => {
  const p = section("event");
  assert.equal(p.script, false, "event has no script");
  assert.equal(p.js, null, "there is no event.js");
  assert.deepEqual(p.layouts.map((l) => [l.id, l.script]), [["default", false], ["countdown", false], ["ticket", false]]);
  assert.deepEqual(p.layouts.filter((l) => /data-element="countdown"/.test(l.html)).map((l) => l.id), ["countdown"]);
  assert.doesNotMatch(layout(p, "countdown").html, /data-countdown|ev-count__left/, "the old line is gone");
  for (const id of ["newsletter", "app-download"]) assert.equal(section(id).script, false, `${id} has no script`);
});

// --- app-download -----------------------------------------------------------------------------------------------

test("app-download: what the app does comes before the stores, the stores are links named by the store with no artwork, and the code is never alone", async () => {
  const p = section("app-download");
  assert.ok(p, "app-download loads");
  const copy = await catalogOf("app-download");
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    const stores = html.match(/<p class="app-download__stores">([\s\S]*?)<\/p>/);
    assert.ok(stores, `${l.id}: the stores`);
    const links = [...stores[1].matchAll(/<a data-element="button" ([^>]*)>([\s\S]*?)<\/a>/g)];
    assert.equal(links.length, 2, `${l.id}: two store links`);
    // The pair is one action: one main-action marking, on the lead link; both links keep the same filled form.
    assert.equal((stores[1].match(/data-primary/g) ?? []).length, 1, `${l.id}: one main action for the pair`);
    assert.match(links[0][1], /data-primary/, `${l.id}: the lead link carries it`);
    for (const [, attrs, inner] of links) {
      assert.match(attrs, /data-form="solid" data-size="l" href="[^"]+"/, `${l.id}: a filled link of one size`);
      assert.match(words(inner), /^(App Store|Google Play)$/, `${l.id}: the label is the store alone: ${words(inner)}`);
      assert.doesNotMatch(inner, /<img|<svg/, `${l.id}: no artwork`);
      assert.doesNotMatch(attrs, /aria-label/, `${l.id}: no hidden name`);
      // The phones it serves are a line of their own beside the button, tied to it.
      const by = attrs.match(/aria-describedby="([^"]+)"/);
      assert.ok(by, `${l.id}: the link is described by the line of the phones it serves`);
      assert.match(stores[1], new RegExp(`<span class="app-download__for" id="${by[1]}">(for iPhone and iPad|for Android phones)</span>`), `${l.id}: the line ${by[1]} in full`);
    }
    const does = l.id === "code" ? copy["code-lede"] : copy["does-1"];
    assert.ok(html.indexOf(does) > 0 && html.indexOf(does) < html.indexOf("app-download__stores"), `${l.id}: what it does before the stores`);
  }
  assert.equal(longCopy["app-download"].en["ios-for"], "for iPhone and iPad", "the fixture copy in full");
  assert.equal(longCopy["app-download"]["pt-BR"]["ios-for"], "para iPhone e iPad", "the fixture copy in full, in pt-BR");
  const code = fill(layout(p, "code").html, copy);
  assert.match(code, /<figure class="ad-code__code">\s*<img [^>]*alt="[^"]{10,}"[^>]*>\s*<figcaption[^>]*>[\s\S]*<a data-element="link"[^>]*href="https?:\/\/[^"]+">[^<]+<\/a><\/figcaption>/, "the code with the address it opens as a link");
  const svg = await readFile(join(p.dir, "catalog", "crossing-code.svg"), "utf8");
  assert.match(svg, /<title>[^<]+<\/title>/, "the code is a drawing with a title");
  assert.doesNotMatch(svg, /<image|base64|<script/, "the code is a static synthetic drawing");
});

// --- In a browser ---------------------------------------------------------------------------------------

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
      if (el.closest('[data-part="busy"], [hidden]')) continue;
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

test("newsletter: an address that is not one shows the error on the field, a good one the success line, and the inline form sits on one row at 1440", { skip: noBrowser, timeout: 120000 }, async () => {
  const p = section("newsletter");
  for (const layoutId of LAYOUTS.newsletter) {
    const { context, page, errors } = await open(await pageFor(p, layoutId));
    try {
      const input = page.locator('input[type="email"]');
      await input.fill("not an address");
      await input.blur();
      const bad = await page.evaluate(() => {
        const i = document.querySelector('input[type="email"]');
        const m = document.getElementById(i.getAttribute("aria-describedby"));
        return { invalid: i.getAttribute("aria-invalid"), state: m.dataset.state, text: m.textContent.trim(), error: m.dataset.error };
      });
      assert.equal(bad.invalid, "true", `${layoutId}: the field is marked invalid`);
      assert.equal(bad.state, "invalid", `${layoutId}: the message shows the error`);
      assert.equal(bad.text, bad.error, `${layoutId}: the error words`);
      await input.fill("ana@example.com");
      await input.blur();
      const good = await page.evaluate(() => {
        const i = document.querySelector('input[type="email"]');
        const m = document.getElementById(i.getAttribute("aria-describedby"));
        return { invalid: i.getAttribute("aria-invalid"), state: m.dataset.state, text: m.textContent.trim(), success: m.dataset.success };
      });
      assert.equal(good.invalid, null, `${layoutId}: valid again`);
      assert.equal(good.state, "success", `${layoutId}: the success line`);
      assert.equal(good.text, good.success, `${layoutId}: the success words`);
      assert.deepEqual(errors, [], layoutId);
      if (layoutId === "inline") {
        const row = await page.evaluate(() => {
          const box = (s) => document.querySelector(s).getBoundingClientRect();
          return { title: box(".nl-line__title"), well: box('[data-element="text-field"] [data-part="box"]'), button: box('[data-element="button"]') };
        });
        assert.ok(Math.abs(row.well.top - row.button.top) <= 2 && row.button.left > row.well.right, `inline: the field and the button on one row ${JSON.stringify(row)}`);
        assert.ok(row.well.left > row.title.right, "inline: the form beside the words");
      }
    } finally {
      await context.close();
    }
  }
});

// A page opened on a clock the test sets: the time is fixed before the page loads, so the script reads it.
async function openAt(url, time, { width = 1440, height = 900, reducedMotion = "no-preference" } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height }, reducedMotion });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: new Date(time) });
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

const leftText = (page) => page.evaluate(() => document.querySelector('.ev-count__clock [data-part="left"]').textContent.trim());

// The clock as it stands: still, the date leading over the line of time left, both inside the clock's row; the rules
// of the band each with words between them.
const clockState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector("section[data-piece]");
    const clock = root.querySelector(".ev-count__clock");
    const date = root.querySelector('.ev-count__clock [data-part="date"]').getBoundingClientRect();
    const left = root.querySelector('.ev-count__clock [data-part="left"]').getBoundingClientRect();
    const box = clock.getBoundingClientRect();
    const inside = (r) => r.width > 0 && r.height > 0 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
    const size = (s) => parseFloat(getComputedStyle(root.querySelector(s)).fontSize);
    const moving = clock.getAnimations({ subtree: true }).length;
    const transitions = [clock, ...clock.querySelectorAll("*")].filter((e) => getComputedStyle(e).transitionDuration.split(",").some((d) => parseFloat(d) > 0)).length;
    // Every horizontal rule drawn across most of the band, by its edge, and every line of words, by its box.
    const wide = root.getBoundingClientRect().width / 2;
    const rules = [];
    const texts = [];
    for (const e of root.querySelectorAll("*")) {
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      // A control's own outline (a button on a look that draws one) is a box, not a rule.
      if (r.width >= wide && !e.closest("a, button, input, [data-element]:not([data-element=definition-list])")) {
        if (parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none") rules.push(r.top);
        if (parseFloat(s.borderBottomWidth) > 0 && s.borderBottomStyle !== "none") rules.push(r.bottom);
      }
      if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) texts.push([r.top, r.bottom]);
    }
    rules.sort((a, b) => a - b);
    const bare = [];
    for (let i = 1; i < rules.length; i++) {
      if (rules[i] - rules[i - 1] < 1) continue;
      if (!texts.some(([t, b]) => t >= rules[i - 1] - 0.5 && b <= rules[i] + 0.5)) bare.push([Math.round(rules[i - 1]), Math.round(rules[i])]);
    }
    return { dateInside: inside(date), leftInside: inside(left), dateLeads: date.top < left.top, dateSize: size('.ev-count__clock [data-part="date"]'), leftSize: size('.ev-count__clock [data-part="left"]'), moving, transitions, bare };
  });

test("newsletter: the address field is never narrower than the button that sends it, on every look at 1440, 768 and 390", { skip: noBrowser, timeout: 180000 }, async () => {
  const p = section("newsletter");
  for (const layoutId of LAYOUTS.newsletter) {
    for (const look of ["Atelier", "Brut", "Kinetic", "Swiss"]) {
      const { context, page } = await open(await pageFor(p, layoutId, { look }));
      try {
        for (const width of [1440, 768, 390]) {
          await page.setViewportSize({ width, height: 900 });
          const sizes = await page.evaluate(() => ({ well: document.querySelector('[data-element="text-field"] [data-part="box"]').getBoundingClientRect().width, button: document.querySelector('form [data-element="button"]').getBoundingClientRect().width }));
          assert.ok(sizes.well >= sizes.button, `${layoutId} ${look} ${width}: the field at least as wide as its button ${JSON.stringify(sizes)}`);
        }
      } finally {
        await context.close();
      }
    }
  }
});

test("event countdown: with no script the as-of phrase shows; the date leads it inside the clock row, larger, with nothing moving and no two rules with nothing between, at 1440, 768 and 390", { skip: noBrowser, timeout: 120000 }, async () => {
  const p = section("event");
  const copy = await catalogOf("event");
  for (const look of ["Brut", "Kinetic"]) {
    const url = await pageFor(p, "countdown", { look });
    for (const width of [1440, 768, 390]) {
      for (const reducedMotion of ["no-preference", "reduce"]) {
        const { context, page } = await open(url, { width, js: false, reducedMotion });
        try {
          const at = `${look} ${width} ${reducedMotion}`;
          assert.equal(await leftText(page), copy["left-asof"], `${at}: the as-of phrase`);
          const s = await clockState(page);
          assert.ok(s.dateInside && s.leftInside, `${at}: the date and the time left both inside the clock row ${JSON.stringify(s)}`);
          assert.ok(s.dateLeads, `${at}: the date comes first`);
          assert.ok(s.dateSize > s.leftSize, `${at}: the date is the lead, ${s.dateSize}px over ${s.leftSize}px`);
          assert.equal(s.moving, 0, `${at}: nothing moves`);
          assert.equal(s.transitions, 0, `${at}: nothing transitions`);
          assert.deepEqual(s.bare, [], `${at}: two rules with nothing between them`);
        } finally {
          await context.close();
        }
      }
    }
  }
});

test("event countdown: the script counts to the start on the visitor's clock, in the words of the markup, says when it runs and that it has passed, under reduced motion too, and rewrites them only when the person comes back", { skip: noBrowser, timeout: 120000 }, async () => {
  const p = section("event");
  const copy = await catalogOf("event");
  const n = (slot, v) => copy[slot].replace("{n}", String(v));
  const url = await pageFor(p, "countdown", { look: "Brut" });
  const cases = [
    ["2099-04-23T10:00:00+01:00", n("left-days", 23)],
    ["2099-05-15T10:00:00+01:00", n("left-day", 1)],
    ["2099-05-15T20:00:00+01:00", n("left-hours", 14)],
    ["2099-05-16T08:50:00+01:00", n("left-hour", 1)],
    ["2099-05-16T09:58:00+01:00", n("left-minutes", 2)],
    ["2099-05-16T09:59:30+01:00", n("left-minute", 1)],
    ["2099-05-16T12:00:00+01:00", copy["left-now"]],
    ["2099-05-17T09:00:00+01:00", copy["left-passed"]],
  ];
  for (const reducedMotion of ["no-preference", "reduce"]) {
    for (const [time, words] of cases) {
      const { context, page, errors } = await openAt(url, time, { reducedMotion });
      try {
        assert.equal(await leftText(page), words, `${time} ${reducedMotion}`);
        const s = await clockState(page);
        assert.equal(s.moving + s.transitions, 0, `${time} ${reducedMotion}: nothing moves`);
        assert.deepEqual(errors, [], `${time} ${reducedMotion}`);
      } finally {
        await context.close();
      }
    }
  }
  // Half an hour before the start, ten minutes in view: nothing is rewritten; the tab shown again writes the words anew.
  const { context, page } = await openAt(url, "2099-05-16T09:30:00+01:00");
  try {
    assert.equal(await leftText(page), n("left-minutes", 30));
    await page.clock.runFor(10 * 60000);
    assert.equal(await leftText(page), n("left-minutes", 30), "no change while the page stays in view");
    await page.evaluate(() => {
      for (const state of ["hidden", "visible"]) {
        Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    assert.equal(await leftText(page), n("left-minutes", 20), "written again when the person comes back");
  } finally {
    await context.close();
  }
});

test("event countdown: the catalog page reads the same form of words from 2026 to 2098, so the checks of it do not depend on the date", { skip: noBrowser, timeout: 60000 }, async () => {
  const copy = await catalogOf("event");
  const days = new RegExp(`^${copy["left-days"].replace("{n}", "\\d+")}$`);
  const url = await pageFor(section("event"), "countdown", { look: "Brut" });
  for (const time of ["2026-12-07T12:00:00Z", "2031-06-01T12:00:00Z", "2098-12-31T12:00:00Z"]) {
    const { context, page } = await openAt(url, time);
    try {
      assert.match(await leftText(page), days, time);
    } finally {
      await context.close();
    }
  }
});

test("app-download: the phone stands upright and flat, and the code keeps its own white paper on a dark look", { skip: noBrowser, timeout: 120000 }, async () => {
  const p = section("app-download");
  for (const layoutId of ["default", "one-trip"]) {
    for (const look of ["Atelier", "Brut", "Kinetic"]) {
      const { context, page } = await open(await pageFor(p, layoutId, { look }));
      try {
        const turned = await page.evaluate(() =>
          [...document.querySelectorAll('[data-element="device-frame"]')].flatMap((f) => {
            const chain = [];
            for (let e = f; e && e !== document.body; e = e.parentElement) chain.push(e);
            return chain.filter((e) => { const s = getComputedStyle(e); return (s.transform !== "none" && s.transform !== "") || s.rotate !== "none" || s.perspective !== "none"; }).map((e) => e.className || e.tagName);
          }),
        );
        assert.deepEqual(turned, [], `${layoutId} ${look}: nothing turned`);
        // The screen fills the body down to its bottom bezel: no chin of body below the picture.
        for (const width of [1440, 768, 390]) {
          await page.setViewportSize({ width, height: 900 });
          const chins = await page.evaluate(() =>
            [...document.querySelectorAll('[data-element="device-frame"]')].map((f) => {
              const screen = f.querySelector('[data-part="screen"]').getBoundingClientRect();
              const img = f.querySelector('[data-part="screen"] > img').getBoundingClientRect();
              const body = f.getBoundingClientRect();
              const s = getComputedStyle(f);
              return { chin: body.bottom - screen.bottom, bezel: parseFloat(s.paddingBottom) + parseFloat(s.borderBottomWidth), picture: screen.bottom - img.bottom };
            }),
          );
          for (const c of chins) {
            assert.ok(c.chin <= c.bezel + 1, `${layoutId} ${look} ${width}: the body ends at its bezel under the screen ${JSON.stringify(c)}`);
            assert.ok(Math.abs(c.picture) <= 1, `${layoutId} ${look} ${width}: the picture fills the screen ${JSON.stringify(c)}`);
          }
        }
      } finally {
        await context.close();
      }
    }
  }
  const { context, page } = await open(await pageFor(p, "code", { theme: "dark", look: "Brut" }), { width: 1440 });
  try {
    const r = await page.evaluate(() => {
      const img = document.querySelector(".ad-code__image");
      const link = document.querySelector(".ad-code__caption a");
      const a = img.getBoundingClientRect();
      const b = link.getBoundingClientRect();
      return { complete: img.complete && img.naturalWidth > 0, size: a.width, near: b.top - a.bottom };
    });
    assert.ok(r.complete, "the code is drawn");
    assert.ok(r.size >= 150, `the code is large enough to scan: ${r.size}px`);
    assert.ok(r.near >= 0 && r.near < 120, `the address sits under the code: ${r.near}px`);
  } finally {
    await context.close();
  }
});

// The countdown in Portuguese: the catalog under the pt-BR long copy, the page in pt-BR, so the script picks the
// singular and the plural by the Portuguese rules (one for 1, other for 2 and up).
test("event countdown: in Portuguese the script writes the singular for one and the plural for more, in the words of the markup", { skip: noBrowser, timeout: 120000 }, async () => {
  const p = section("event");
  const pt = longCopy["event-layouts"]["pt-BR"];
  const tmp = await mkdtemp(join(dir, "event-pt-"));
  await cp(p.dir, tmp, { recursive: true });
  const catalog = YAML.parse(await readFile(join(p.dir, "catalog.yaml"), "utf8"));
  await writeFile(join(tmp, "catalog.yaml"), YAML.stringify({ ...catalog, ...pt }));
  const page0 = await barePage({ item: { ...p, dir: tmp }, layout: "countdown", look: await presetLook("Brut"), theme: "light", rel: "./", scripts: await itemScripts(itemElements(p)) });
  const html = page0.replace(/<html lang="[^"]*"/, '<html lang="pt-BR"');
  assert.match(html, /<html lang="pt-BR"/, "the page is in Portuguese");
  const file = join(dir, `event--countdown--pt--${Math.random().toString(36).slice(2, 8)}.html`);
  await writeFile(file, html);
  const url = pathToFileURL(file).href;
  const n = (slot, v) => pt[slot].replace("{n}", String(v));
  const cases = [
    ["2099-04-23T10:00:00+01:00", n("left-days", 23)],
    ["2099-05-15T10:00:00+01:00", n("left-day", 1)],
    ["2099-05-15T20:00:00+01:00", n("left-hours", 14)],
    ["2099-05-16T08:50:00+01:00", n("left-hour", 1)],
    ["2099-05-16T09:58:00+01:00", n("left-minutes", 2)],
    ["2099-05-16T09:59:30+01:00", n("left-minute", 1)],
    ["2099-05-16T12:00:00+01:00", pt["left-now"]],
    ["2099-05-17T09:00:00+01:00", pt["left-passed"]],
  ];
  for (const [time, words] of cases) {
    const { context, page, errors } = await openAt(url, time);
    try {
      assert.equal(await leftText(page), words, time);
      assert.deepEqual(errors, [], time);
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

test("a hint a layout lists quotes that layout's own reading, never the section's first-view sentence", () => {
  for (const id of SECTIONS) {
    const generic = (rule) => `${rule} is not ${article(id)} ${id} rule; it reads the first view of a fixture page that holds only this band`;
    for (const l of section(id).layouts) {
      for (const h of l.expected?.hint ?? []) assert.notEqual(h.reason, generic(h.rule), `${id} ${l.id}: ${h.rule} quotes the section's sentence`);
    }
  }
});

test("the three sections set their headings on one clamp of 3vw and their sizes on the scale", () => {
  for (const id of SECTIONS) {
    for (const l of section(id).layouts) {
      const css = noComments(l.css);
      for (const [, vw] of css.matchAll(/\.[a-z-]+__title[^{]*\{[^}]*font-size:\s*clamp\([^;]*?([\d.]+)vw/g)) assert.equal(vw, "3", `${id} ${l.id}: a heading clamp at ${vw}vw`);
      assert.doesNotMatch(css, /1\.0625rem/, `${id} ${l.id}: a size off the scale`);
    }
  }
});

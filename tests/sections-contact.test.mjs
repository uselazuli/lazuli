// The contact, locations and booking sections: what each layout is made of and lists (static), the effect rows, what
// each section must hold (every contact layout says who answers and how soon and gives a phone that rings; every
// locations layout gives hours as real times and a link out to a map by address, with a drawn map that fetches
// nothing; every booking layout shows the price and length of each service, a taken time in words and no line that
// hurries), a render of every layout in a real browser (no console error, nothing hidden at rest in the first view,
// every data-element a loaded element, complete with JavaScript off, nothing running off the side at 1440 and 390),
// the empty form marking each field invalid, the list of practices with none, one and three hundred items, a day
// tile that is its own radio, the booking summary following the form, the week's table on a phone, the cost terms on
// one line, the cropped map keeping its marks, the long fixture copy at 390, and the default of each section through
// check-design on Swiss at 1440.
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
const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-contact-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const layout = (p, id) => p?.layouts.find((l) => l.id === id);
const SECTIONS = ["contact", "locations", "booking"];
// Everything read before the first test is declared, so no test starts while the file is still loading.
await copyFonts(dir);
const loaded = new Set(elements.map((e) => e.id));
const longCopy = YAML.parse(await readFile(join(FIX, "copy.yaml"), "utf8"));
const catalogOf = async (id) => YAML.parse(await readFile(join(section(id).dir, "catalog.yaml"), "utf8"));

const LAYOUTS = {
  contact: ["default", "channels-first", "split-hours", "one-line", "by-reason", "person"],
  locations: ["default", "one-place", "route"],
  booking: ["default", "week-table", "check"],
};
const ELEMENTS = {
  contact: {
    default: ["text-field", "textarea", "button", "link"],
    "channels-first": ["link", "text-field", "textarea", "button"],
    "split-hours": ["definition-list", "link", "text-field", "textarea", "button"],
    "one-line": ["text-field", "button", "link"],
    "by-reason": ["radio-group", "text-field", "textarea", "button", "link"],
    person: ["avatar", "link", "textarea", "text-field", "button"],
  },
  locations: {
    default: ["link"],
    "one-place": ["link", "definition-list"],
    route: ["link"],
  },
  booking: {
    default: ["choice-cards", "text-field", "definition-list", "button"],
    "week-table": ["select", "text-field", "button"],
    check: ["stepper", "link", "definition-list", "text-field", "button"],
  },
};
// The slot of each contact layout that says who answers and how soon.
const PROMISE = {
  default: "promise",
  "channels-first": "promise",
  "split-hours": "promise",
  "one-line": "line-title",
  "by-reason": "reason-1-detail",
  person: "who-promise",
};
const HYPOTHESIS = { contact: "CH34", locations: "CH35", booking: "CH36" };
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
const text = (html) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("the three sections load with the effect, the hypothesis row and the default first with no hints of its own rules", async () => {
  const rows = await readFile(join(KIT_COMPONENTS_DIR, "HYPOTHESES.md"), "utf8");
  for (const id of SECTIONS) {
    const p = section(id);
    assert.ok(p, `${id} loads`);
    assert.equal(p.hypothesis, HYPOTHESIS[id]);
    assert.match(rows, new RegExp(`^\\| ${HYPOTHESIS[id]} \\| ${id}: `, "m"), `${id} row`);
    assert.deepEqual(p.expected.fail, [], `${id} expected fail`);
    for (const h of p.expected.hint) {
      assert.ok(!p.rules.includes(h.rule), `${id}: ${h.rule} is a rule of the section`);
      if (h.widths) continue;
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
      assert.doesNotMatch(l.html, /\u2014/, `${id} ${l.id}: no em dash`);
      if (l.id === "default") continue;
      assert.match(l.html.trim(), new RegExp(`^<!--[\\s\\S]*?-->\\s*<section data-piece="${id}" data-layout="${l.id}"`), `${id} ${l.id} markup root`);
      const selectors = noComments(l.css).replace(/@[a-z-]+[^{]*\{/g, "").match(/[^{}]+(?=\{)/g) ?? [];
      for (const s of selectors.flatMap(splitSelectors).map((x) => x.trim()).filter(Boolean)) {
        assert.ok(s.includes(`[data-layout="${l.id}"]`), `${id} ${l.id}: the selector ${s} is not scoped to the layout`);
      }
    }
  });

  test(`every slot of every ${id} layout has catalog copy, every picture is a synthetic SVG, and each layout holds one h2 and no h1`, async () => {
    const p = section(id);
    assert.ok(p, `${id} loads`);
    const copy = await catalogOf(id);
    for (const l of p.layouts) {
      for (const [, slot] of l.html.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) assert.ok(copy[slot] !== undefined, `${id} ${l.id}: catalog.yaml has no ${slot}`);
      assert.equal(l.html.match(/<h2[\s>]/g)?.length, 1, `${id} ${l.id}: one h2`);
      assert.doesNotMatch(l.html, /<h1[\s>]/, `${id} ${l.id}: no h1, the band sits under a page opening`);
    }
    for (const [slot, value] of Object.entries(copy)) {
      if (/(?:^|-)src$/.test(slot)) {
        assert.match(String(value), /^catalog\/[a-z0-9-]+\.svg$/, `${id}: ${slot} is an SVG file beside the section`);
        assert.match((await readFile(join(p.dir, value), "utf8")).trimStart(), /^<svg[\s>]/, `${id}: ${value} is a synthetic SVG`);
      }
    }
  });
}

// Every input a form asks the person to type into has a real label, its autocomplete token, a name and a message tied
// to it; the form posts with no script and its button says what it does.
function assertForm(html, where) {
  assert.match(html, /<form [^>]*action="\{\{[a-z-]+\}\}"[^>]*method="post"/, `${where}: posts with no script`);
  assert.match(html, /<button type="submit" data-element="button"/, `${where}: a real submit button`);
  const inputs = [...html.matchAll(/<(input|textarea|select) [^>]*>/g)].map((m) => m[0]).filter((i) => !/type="(radio|checkbox|hidden)"/.test(i));
  assert.ok(inputs.length > 0, `${where}: fields`);
  for (const input of inputs) {
    const id = input.match(/ id="([^"]+)"/)[1];
    assert.match(html, new RegExp(`<label [^>]*for="${id}"`), `${where}: ${id} has a label`);
    assert.match(input, /\bname="[a-z-]+"/, `${where}: ${id} is sent`);
    if (input.startsWith("<input")) assert.match(input, /\bautocomplete="[a-z-]+"/, `${where}: ${id} has an autocomplete token`);
    const described = input.match(/aria-describedby="([^"]+)"/)[1].split(/\s+/);
    for (const d of described) assert.match(html, new RegExp(`id="${d}"`), `${where}: ${d} exists`);
  }
  const typeOf = (name) => inputs.find((i) => i.includes(`name="${name}"`))?.match(/type="([a-z]+)"/)?.[1];
  for (const [name, type] of [["email", "email"], ["phone", "tel"], ["line-phone", "tel"]]) if (typeOf(name)) assert.equal(typeOf(name), type, `${where}: ${name} brings the ${type} keyboard`);
}

test("contact: every layout is a form that posts with no script, says who answers and how soon, and gives a phone that rings", async () => {
  const p = section("contact");
  assert.ok(p, "contact loads");
  const copy = await catalogOf("contact");
  for (const l of p.layouts) {
    assertForm(l.html, `contact ${l.id}`);
    assert.match(l.html, /href="\{\{phone-href\}\}"/, `${l.id}: the phone as a link`);
    assert.match(copy["phone-href"], /^tel:\+\d+$/, "a tel: link");
    assert.match(l.html, /href="\{\{email-href\}\}"/, `${l.id}: the email as a link`);
    assert.ok(l.html.includes(`{{${PROMISE[l.id]}}}`), `${l.id}: holds its promise`);
    assert.match(copy[PROMISE[l.id]], /\b(repl(y|ies)|rings? you back|confirm)\b/i, `${l.id}: the promise says who answers`);
    assert.match(copy[PROMISE[l.id]], /\b(within|same|before|today)\b/i, `${l.id}: the promise says how soon`);
    const label = fill(l.html.match(/<button type="submit"[\s\S]*?<\/button>/)[0], copy);
    assert.doesNotMatch(text(label).trim(), /^(send|submit|ok)$/i, `${l.id}: the button says more than send`);
  }
  assert.match(copy["email-href"], /^mailto:/, "a mailto: link");
  // Asked first what the message is about, the person still sees the other ways in, the workshop address among them.
  const why = layout(p, "by-reason").html;
  assert.ok(why.includes("{{street}}") && why.includes("{{town}}"), "by-reason: the workshop address");
  // The default promise is tied to its button, so it is read with it.
  assert.match(p.layouts[0].html, /<button type="submit"[^>]*aria-describedby="contact-promise"/);
});

test("locations: every layout gives hours as real times, a phone that rings and a link out to a map by address, and the map fetches nothing", async () => {
  const p = section("locations");
  assert.ok(p, "locations loads");
  const copy = await catalogOf("locations");
  for (const l of p.layouts) {
    const html = fill(l.html, copy);
    const times = [...html.matchAll(/<time datetime="([^"]+)">/g)].map((m) => m[1]);
    assert.ok(times.length >= 2, `${l.id}: hours as times`);
    for (const t of times) assert.match(t, /^\d{2}:\d{2}$/, `${l.id}: ${t} is a machine time`);
    assert.match(html, /href="tel:\+\d+"/, `${l.id}: a phone link`);
    const maps = [...html.matchAll(/href="(https:\/\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(maps.length >= 1, `${l.id}: a link out to a map`);
    for (const m of maps) assert.match(decodeURIComponent(m), /\?query=\d+ [A-Z][a-z]+ [A-Z][a-z]+, Bradwell$/, `${l.id}: the link searches the address`);
    assert.doesNotMatch(l.html, /<(iframe|img|image|script|object|embed)\b|url\(|xlink:href|<use\b/i, `${l.id}: no embedded map, tile or picture`);
    assert.match(l.html, /<svg [^>]*aria-hidden="true"/, `${l.id}: the map is drawn and hidden from assistive tech`);
    assert.match(l.html, /<figcaption/, `${l.id}: the map says in words where the place is`);
  }
  assert.doesNotMatch([p.css, ...p.layouts.map((l) => l.css)].join("\n"), /url\(/, "no picture in the CSS");
  // object-fit does nothing on an inline svg; its crop is the preserveAspectRatio of the drawing.
  assert.doesNotMatch(noComments([p.css, ...p.layouts.map((l) => l.css)].join("\n")), /object-fit/, "no object-fit on the drawn map");
  // The pins and the caption are drawn for the practices of the list: the caption names each one by its letter, so a
  // person who cannot see the letters on the map still knows which practice each is.
  const fixture = longCopy.locations;
  for (const c of [copy, fixture.en, fixture["pt-BR"]]) {
    for (const [n, k] of [[1, "a"], [2, "b"], [3, "c"]]) {
      const name = c[`place-${n}-name`] ?? copy[`place-${n}-name`];
      assert.ok(c[`map-${k}`].startsWith(`${k.toUpperCase()}: `) && c[`map-${k}`].includes(name), `the key names ${name} by its letter`);
    }
  }
  for (const where of [p.html, await readFile(join(p.dir, "catalog.yaml"), "utf8")]) {
    assert.match(where.replace(/\s+#?\s*/g, " "), /pins and the caption are the project's own drawing and must follow the list/, "says the drawing follows the list");
  }
});

test("booking: every service shows its price and length, a taken time says so, nothing hurries, and the booking shows what it costs before the button", async () => {
  const p = section("booking");
  assert.ok(p, "booking loads");
  const copy = await catalogOf("booking");
  for (const l of p.layouts) {
    assertForm(l.html, `booking ${l.id}`);
    const html = fill(l.html, copy);
    assert.doesNotMatch(text(html), /\bonly \d|\bleft\b|hurry|selling fast|last chance|in demand|people are|countdown|expires/i, `${l.id}: no line that hurries`);
    const button = html.indexOf('<button type="submit"');
    assert.ok(html.lastIndexOf(copy["s2-price"], button) > -1, `${l.id}: the price shows before the button`);
    // The person may change the service after the page opens, so the button never names one.
    const label = text(fill(l.html.match(/<button type="submit"[\s\S]*?<\/button>/)[0], copy)).trim();
    for (const n of [1, 2, 3]) assert.ok(!label.toLowerCase().includes(copy[`s${n}`].toLowerCase()), `${l.id}: the button names no service (${label})`);
  }
  const fixture = longCopy.booking;
  for (const c of [fixture.en, fixture["pt-BR"], longCopy["booking-layouts"].en]) {
    for (const n of [1, 2, 3]) assert.ok(!c.confirm.toLowerCase().includes((c[`s${n}`] ?? fixture.en[`s${n}`]).toLowerCase()), `the fixture button "${c.confirm}" names no service`);
  }
  const one = layout(p, "default").html;
  for (const n of [1, 2, 3]) assert.ok(one.includes(`{{s${n}-price}}`) && one.includes(`{{s${n}-time}}`), `service ${n} price and length`);
  for (const taken of one.match(/<label class="bk__time"><input [^>]*disabled[^>]*>[\s\S]*?<\/label>/g) ?? ["none"]) assert.match(taken, /\{\{taken\}\}/, "a taken time says so");
  assert.equal([...one.matchAll(/name="day"/g)].length, 6, "six days");
  const week = layout(p, "week-table").html;
  for (const slot of week.match(/<input type="radio" name="slot"[^>]*>/g)) assert.match(slot, /aria-label="\{\{[a-z]+-long\}\}, \{\{t\d\}\}"/, "every free time is named by its day and hour");
  assert.match(week, /<table/, "the week is a table");
  assert.match(layout(p, "check").html, /data-element="stepper"/, "the steps show where the person is");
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

// --- In a browser ---------------------------------------------------------------------------------------

const pageFor = pagesIn(dir);

// Every element in the first view that holds text or an image, hidden by opacity, visibility or display. The line
// that stands in for an empty list of practices is hidden while the list holds one.
const hiddenAtRest = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.querySelector("section[data-piece]");
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top >= innerHeight || r.bottom <= 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.tagName === "IMG";
      if (!own) continue;
      if (el.closest('[class$="__empty"]') || el.closest('[data-part="busy"]') || el.closest("svg")) continue;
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
            // Every field and every choice has its label in sight, never only a placeholder.
            const unseen = await page.evaluate(() =>
              [...document.querySelectorAll("section[data-piece] :is(input, textarea, select):not([type=hidden])")]
                .filter((i) => !i.getAttribute("aria-label") && ![...i.labels].some((l) => l.checkVisibility() && l.getBoundingClientRect().width > 0))
                .map((i) => i.id || i.value),
            );
            assert.deepEqual(unseen, [], `labels in sight at ${width} with js ${js}`);
          } finally {
            await context.close();
          }
        }
      }
    });
  }
}

for (const [id, layouts] of [["contact", LAYOUTS.contact], ["booking", LAYOUTS.booking]]) {
  for (const layoutId of layouts) {
    test(`${id} ${layoutId}: sending the empty form marks each field invalid and shows its own error, tied to it`, { skip: noBrowser, timeout: 60000 }, async () => {
      const { context, page, errors } = await open(await pageFor(section(id), layoutId), { width: 1440 });
      try {
        await page.locator('section[data-piece] button[type="submit"]').first().click();
        const fields = await page.evaluate(() =>
          [...document.querySelectorAll("section[data-piece] :is(input, textarea)[required]:not([type=radio], [type=checkbox])")].map((i) => {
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
}

// CR9 to CR11: the list of practices with none, one and three hundred, at 1440 and 390.
test("locations: the list of practices holds none, one and three hundred, and with none says what to do instead", { skip: noBrowser, timeout: 180000 }, async () => {
  const url = await pageFor(section("locations"), "default");
  for (const count of [0, 1, 300]) {
    for (const width of [1440, 390]) {
      const { context, page, errors } = await open(url, { width, height: width === 390 ? 844 : 900, js: false });
      const at = `${count} practices at ${width}`;
      try {
        const state = await page.evaluate((n) => {
          const list = document.querySelector(".loc__places");
          const items = [...list.children];
          for (const li of items) li.remove();
          for (let i = 0; i < n; i += 1) list.append(items[i % items.length].cloneNode(true));
          const shown = (el) => el.checkVisibility() && el.getBoundingClientRect().height > 0;
          const last = list.lastElementChild;
          const s = document.querySelector("section[data-piece]").getBoundingClientRect();
          return {
            empty: shown(document.querySelector(".loc__empty")),
            map: shown(document.querySelector(".loc__map")),
            list: list.children.length ? shown(list) : false,
            lastInside: last ? last.getBoundingClientRect().right <= s.right + 1 && last.getBoundingClientRect().height > 0 : null,
            heading: shown(document.querySelector(".loc__title")),
          };
        }, count);
        assert.deepEqual(errors, [], at);
        assert.ok((await sideways(page)) <= 0, `${at}: nothing runs off the side`);
        assert.equal(state.heading, true, `${at}: the heading stays`);
        assert.equal(state.empty, count === 0, `${at}: the line for no practice`);
        assert.equal(state.map, count > 0, `${at}: the map shows only with a practice to point at`);
        if (count > 0) assert.equal(state.lastInside, true, `${at}: the last practice is laid out inside the band`);
      } finally {
        await context.close();
      }
    }
  }
});

test("booking: a day or time tile is its own radio: a click on the tile chooses it, the chosen tile turns to the ink, focus draws a ring", { skip: noBrowser, timeout: 60000 }, async () => {
  const { context, page } = await open(await pageFor(section("booking"), "default", { look: "Atelier" }), { width: 1440 });
  try {
    const tile = page.locator(".bk__day").first();
    const before = await tile.evaluate((el) => getComputedStyle(el).backgroundColor);
    await tile.click();
    assert.equal(await page.locator('input[name="day"]').first().isChecked(), true, "the click chose the day");
    assert.notEqual(await tile.evaluate((el) => getComputedStyle(el).backgroundColor), before, "the chosen tile looks chosen");
    const label = await page.locator('input[name="day"]').first().evaluate((i) => i.labels[0].textContent.trim());
    assert.match(label, /^Mon 8 Dec$/, "the day is named by its weekday and date");
    await page.locator('input[name="day"]').first().focus();
    await page.keyboard.press("ArrowRight");
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    assert.equal(ring, "solid", "focus draws a ring");
    assert.equal(await page.locator('input[name="time"][disabled]').count(), 2, "two taken times cannot be chosen");
  } finally {
    await context.close();
  }
});

// What each part of the booking summary says, and its machine time where it has one.
const summary = (page) =>
  page.evaluate(() => Object.fromEntries([...document.querySelectorAll("section[data-piece] [data-sum]")].map((el) => [el.dataset.sum, { text: el.textContent.replace(/\s+/g, " ").trim(), datetime: el.getAttribute("datetime") }])));
const pick = (page, selector) => page.locator(`section[data-piece] label:has(${selector})`).click();

test("booking default: after a change of service, day and time the summary names what is chosen, its price and when it ends; with no script it says it shows the booking the form starts on", { skip: noBrowser, timeout: 60000 }, async () => {
  const copy = await catalogOf("booking");
  const url = await pageFor(section("booking"), "default");
  const off = await open(url, { width: 1440, js: false });
  try {
    assert.equal(await off.page.locator("[data-sum-note]").isVisible(), true, "with no script the summary says it is the booking the form starts on");
    assert.equal((await summary(off.page)).service.text, copy.s2);
  } finally {
    await off.context.close();
  }
  const { context, page, errors } = await open(url, { width: 1440 });
  try {
    assert.equal(await page.locator("[data-sum-note]").isVisible(), false, "with the script the summary follows the form, so the note goes");
    await pick(page, 'input[name="service"][value="bath"]');
    await pick(page, 'input[name="day"][value="2026-12-08"]');
    await pick(page, 'input[name="time"][value="13:30"]');
    let sum = await summary(page);
    assert.deepEqual(sum.service, { text: copy.s1, datetime: null });
    assert.deepEqual(sum.price, { text: copy["s1-price"], datetime: null });
    assert.deepEqual(sum.day, { text: copy["mon-long"], datetime: "2026-12-08" });
    assert.deepEqual(sum.start, { text: copy.t4, datetime: "2026-12-08T13:30" });
    assert.deepEqual(sum.end, { text: copy["chosen-end"].replace("12:30", "14:30"), datetime: "2026-12-08T14:30" }, "an hour's bath ends an hour after drop-off");
    await pick(page, 'input[name="service"][value="nails"]');
    sum = await summary(page);
    assert.equal(sum.service.text, copy.s3);
    assert.equal(sum.price.text, copy["s3-price"]);
    assert.deepEqual(sum.end, { text: copy["chosen-end"].replace("12:30", "13:45"), datetime: "2026-12-08T13:45" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("booking week-table: after a change of service and time the line names what is chosen; on a phone the chosen time is in view and a line says the table slides", { skip: noBrowser, timeout: 90000 }, async () => {
  const copy = await catalogOf("booking");
  const url = await pageFor(section("booking"), "week-table");
  const { context, page, errors } = await open(url, { width: 1440 });
  try {
    await page.selectOption("#booking-week-service", "nails");
    await pick(page, 'input[value="2026-12-08T12:00"]');
    const line = (await page.locator("#booking-week-line").textContent()).replace(/\s+/g, " ").trim();
    assert.equal(line, `${copy["mon-long"]}, ${copy.t3}: ${copy["s3-option"]}.`);
    assert.equal(await page.locator("[data-sum-note]").isVisible(), false);
    assert.equal(await page.locator(".bk-week__slide").isVisible(), false, "at 1440 the table does not scroll, so no line says it does");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
  for (const look of ["Atelier", "Brut"]) {
    const phone = await open(await pageFor(section("booking"), "week-table", { look }), { width: 390, height: 844 });
    try {
      const state = await phone.page.evaluate(() => {
        const box = document.querySelector(".bk-week__scroll");
        const on = box.querySelector("input:checked").closest("label").getBoundingClientRect();
        const b = box.getBoundingClientRect();
        return { scrolls: box.scrollWidth > box.clientWidth, inside: on.left >= b.left - 1 && on.right <= b.right + 1 };
      });
      assert.equal(state.scrolls, true, `${look}: the table scrolls at 390`);
      assert.equal(state.inside, true, `${look}: the chosen time is in view on load`);
      assert.equal(await phone.page.locator(".bk-week__slide").isVisible(), true, `${look}: a line says the table slides`);
      assert.ok((await lastLine(phone.page, ".bk-week__slots > legend")) > 1, `${look}: the legend ends on more than one word`);
    } finally {
      await phone.context.close();
    }
  }
});

// How many words the last line of an element holds.
const lastLine = (page, selector) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    const tops = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (const m of n.textContent.matchAll(/\S+/g)) {
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        tops.push(range.getBoundingClientRect().top);
      }
    }
    const last = Math.max(...tops);
    return tops.filter((t) => Math.abs(t - last) < 3).length;
  }, selector);

test("booking check: wherever the leaders show, every term of what it costs stays on one line beside its leader", { skip: noBrowser, timeout: 90000 }, async () => {
  for (const [look, width] of [["Atelier", 1440], ["Atelier", 768], ["Brut", 1440], ["Brut", 768]]) {
    const { context, page } = await open(await pageFor(section("booking"), "check", { look }), { width, height: 900 });
    try {
      const lines = await page.evaluate(() =>
        [...document.querySelectorAll(".bk-check__lines dt")].map((dt) => {
          const range = document.createRange();
          range.selectNodeContents(dt);
          return [dt.textContent.trim(), new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size];
        }),
      );
      for (const [term, n] of lines) assert.equal(n, 1, `${look} at ${width}: ${term} on one line`);
    } finally {
      await context.close();
    }
  }
});

test("locations: on a phone the cropped map keeps every pin, and on the way there the station and the start of the walk", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const [layoutId, marks] of [["default", [".loc__pin"]], ["route", [".loc-way__station", ".loc-way__start", ".loc-way__pin"]]]) {
    const { context, page } = await open(await pageFor(section("locations"), layoutId), { width: 390, height: 844 });
    try {
      const out = await page.evaluate((sels) => {
        const svg = document.querySelector("section[data-piece] figure svg").getBoundingClientRect();
        return sels.flatMap((s) => [...document.querySelectorAll(s)].map((el) => {
          const r = el.getBoundingClientRect();
          return [s, r.left >= svg.left - 0.5 && r.right <= svg.right + 0.5 && r.top >= svg.top - 0.5 && r.bottom <= svg.bottom + 0.5];
        }));
      }, marks);
      for (const [s, inside] of out) assert.equal(inside, true, `${layoutId}: ${s} inside the crop at 390`);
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

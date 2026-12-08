// The countdown, in a real browser against a fixed clock: in both forms it says the time left to the start on the
// visitor's own clock, in the words its markup carries (the nearest whole number of days, then hours, then the minutes
// still to run), the words of data-now while the day runs and those of data-passed after it; in Portuguese the
// singular and the plural by the page's language; with no script the as-of phrase of the markup; the same under
// reduced motion; never rewritten while the page stays in view, only when the person comes back to it (the tab shown
// again, the page restored from the back-forward cache), with nothing moving and no live region; the same words in any
// time zone; the fixture page the same on any date.
// Each page holds the element alone in the Swiss look on the synthetic Brand, with its script, as visual-check builds it.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import YAML from "yaml";
import { barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { ELEMENT_FIXTURE_DIR } from "../scripts/build-element-fixtures.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-display-countdown-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);
const FORMS = ["line", "block"];

// One page with the element in a form; lang sets the page language, copy replaces catalog slots.
async function pageFor(id, form, { lang, copy } = {}) {
  let item = byId(id);
  if (copy) {
    const tmp = await mkdtemp(join(dir, `${id}-copy-`));
    await cp(item.dir, tmp, { recursive: true });
    const catalog = YAML.parse(await readFile(join(item.dir, "catalog.yaml"), "utf8"));
    await writeFile(join(tmp, "catalog.yaml"), YAML.stringify({ ...catalog, ...copy }));
    item = { ...item, dir: tmp };
  }
  const look = await presetLook("Swiss");
  let html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  if (lang) html = html.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`);
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function openAt(url, time, { reduced = false, js = true } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: js });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (time) await page.clock.install({ time: new Date(time) });
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);
const catalog = YAML.parse(await readFile(join(byId("countdown")?.dir ?? dir, "catalog.yaml"), "utf8").catch(() => "{}")) ?? {};
const n = (copy, slot, v) => copy[slot].replace("{n}", String(v));
const leftText = (page) => page.evaluate(() => document.querySelector('[data-element="countdown"] [data-part="left"]').textContent.trim());
const stillness = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="countdown"]');
    const moving = root.getAnimations({ subtree: true }).length;
    const transitions = [root, ...root.querySelectorAll("*")].filter((e) => getComputedStyle(e).transitionDuration.split(",").some((d) => parseFloat(d) > 0)).length;
    const live = [root, ...root.querySelectorAll("*")].filter((e) => e.hasAttribute("aria-live") || ["status", "timer", "alert", "log"].includes(e.getAttribute("role"))).length;
    return { moving, transitions, live };
  });

// The catalog's start is 21 March 2099, 9:00 Eastern Daylight Time (UTC-4), the end 15:00 the same day.
const CASES = (copy) => [
  ["2099-03-02T09:00:00-04:00", n(copy, "left-days", 19)],
  ["2099-03-20T09:00:00-04:00", n(copy, "left-day", 1)],
  ["2099-03-20T19:00:00-04:00", n(copy, "left-hours", 14)],
  ["2099-03-21T07:50:00-04:00", n(copy, "left-hour", 1)],
  ["2099-03-21T08:58:00-04:00", n(copy, "left-minutes", 2)],
  ["2099-03-21T08:59:30-04:00", n(copy, "left-minute", 1)],
  ["2099-03-21T09:00:00-04:00", copy["left-now"]],
  ["2099-03-21T12:00:00-04:00", copy["left-now"]],
  ["2099-03-21T15:00:00-04:00", copy["left-passed"]],
  ["2099-03-22T09:00:00-04:00", copy["left-passed"]],
];

test("countdown loads as a display element with a script, two forms, the line first, and no motion", () => {
  const e = byId("countdown");
  assert.ok(e, "countdown loads");
  assert.ok(e.forms.every((f) => f.html === null || f.html.includes('data-part="left"')));
  assert.equal(e.family, "display");
  assert.deepEqual(e.forms.map((f) => f.id), FORMS);
  assert.equal(e.script, true);
  assert.equal(e.motion, false);
  assert.doesNotMatch(e.js, /requestAnimationFrame|setInterval\(|setTimeout\(|lazuliMotion/, "no timer, no frame loop and not the runtime");
  for (const slot of ["starts-iso", "ends-iso", "date", "zone", "left-asof", "left-days", "left-day", "left-hours", "left-hour", "left-minutes", "left-minute", "left-now", "left-passed"]) {
    assert.ok(e.slots.includes(slot), `slot ${slot}`);
  }
});

for (const form of FORMS) {
  test(`countdown ${form}: the time left on the visitor's clock in the words of the markup, the words of the day while it runs and after it, under reduced motion too`, { skip: noBrowser, timeout: 120000 }, async () => {
    const url = await pageFor("countdown", form);
    for (const reduced of [false, true]) {
      for (const [time, words] of CASES(catalog)) {
        const { context, page, errors } = await openAt(url, time, { reduced });
        try {
          assert.equal(await leftText(page), words, `${form} ${time} reduced ${reduced}`);
          assert.deepEqual(await stillness(page), { moving: 0, transitions: 0, live: 0 }, `${form} ${time}: nothing moves and nothing is announced`);
          assert.deepEqual(errors, [], `${form} ${time}`);
        } finally {
          await context.close();
        }
      }
    }
  });

  test(`countdown ${form}: with no script the as-of phrase of the markup shows, beside the date in a time element`, { skip: noBrowser, timeout: 60000 }, async () => {
    const { context, page } = await openAt(await pageFor("countdown", form), "2099-03-11T09:00:00-04:00", { js: false });
    try {
      assert.equal(await leftText(page), catalog["left-asof"]);
      const date = await page.evaluate(() => {
        const t = document.querySelector('[data-element="countdown"] [data-part="date"] time');
        const r = t.getBoundingClientRect();
        return { datetime: t.getAttribute("datetime"), seen: r.width > 0 && r.height > 0 };
      });
      assert.deepEqual(date, { datetime: catalog["starts-iso"], seen: true });
    } finally {
      await context.close();
    }
  });
}

// The tab hidden and shown again, and the page restored from the back-forward cache, as the browser signals them.
const comeBack = (page, how) =>
  page.evaluate((how) => {
    if (how === "pageshow") {
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      return;
    }
    for (const state of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  }, how);

test("countdown: nothing updates while the page stays in view; the words are written again only when the person comes back to it", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const how of ["visibilitychange", "pageshow"]) {
    const { context, page } = await openAt(await pageFor("countdown", "line"), "2099-03-21T08:30:00-04:00");
    try {
      assert.equal(await leftText(page), n(catalog, "left-minutes", 30));
      await page.evaluate(() => {
        window.__writes = 0;
        new MutationObserver((list) => (window.__writes += list.length)).observe(document.querySelector('[data-element="countdown"]'), { childList: true, characterData: true, subtree: true, attributes: true });
      });
      // Ten minutes in view, then past the start: the words stay as they were written.
      await page.clock.runFor(10 * 60000);
      assert.equal(await leftText(page), n(catalog, "left-minutes", 30), `${how}: no change in view`);
      await page.clock.runFor(30 * 60000);
      assert.equal(await leftText(page), n(catalog, "left-minutes", 30), `${how}: no change past the start`);
      assert.equal(await page.evaluate(() => window.__writes), 0, `${how}: nothing written while in view`);
      await comeBack(page, how);
      assert.equal(await leftText(page), catalog["left-now"], `${how}: written again on return`);
      // Coming back again with the same words writes nothing.
      const before = await page.evaluate(() => window.__writes);
      await comeBack(page, how);
      assert.equal(await page.evaluate(() => window.__writes), before, `${how}: the same words are not written again`);
    } finally {
      await context.close();
    }
  }
});

test("countdown: the words do not depend on the visitor's time zone, across the change of clocks", { skip: noBrowser, timeout: 60000 }, async () => {
  const url = await pageFor("countdown", "line");
  for (const timezoneId of ["Europe/London", "Asia/Tokyo", "America/Los_Angeles"]) {
    const context = await (await sharedBrowser()).newContext({ timezoneId });
    try {
      const page = await context.newPage();
      // 2 March 2099 9:00 at the start's offset; the US change of clocks on 8 March falls between it and the start.
      await page.clock.install({ time: new Date("2099-03-02T09:00:00-04:00") });
      await page.goto(url, { waitUntil: "load" });
      assert.equal(await leftText(page), n(catalog, "left-days", 19), timezoneId);
    } finally {
      await context.close();
    }
  }
});

test("countdown: the fixture page reads the same form of words on any date the checks run on, the past one passed and the 2099 one in days", { skip: noBrowser, timeout: 60000 }, async () => {
  const [past, ahead] = YAML.parse(await readFile(join(ELEMENT_FIXTURE_DIR, "copy.yaml"), "utf8")).countdown;
  const days = new RegExp(`^${ahead["left-days"].replace("{n}", "\\d+")}$`);
  for (const time of ["2026-12-07T12:00:00Z", "2031-06-01T12:00:00Z", "2098-12-31T12:00:00Z"]) {
    const { context, page } = await openAt(pathToFileURL(join(ELEMENT_FIXTURE_DIR, "display.html")).href, time);
    try {
      const words = await page.evaluate(() => [...document.querySelectorAll('[data-element="countdown"] [data-part="left"]')].map((e) => e.textContent.trim()));
      assert.equal(words.length, 2, time);
      assert.equal(words[0], past["left-passed"], time);
      assert.match(words[1], days, time);
    } finally {
      await context.close();
    }
  }
});

test("countdown: the catalog pages visual-check renders read the same form of words from 2026 to 2098", { skip: noBrowser, timeout: 60000 }, async () => {
  const days = new RegExp(`^${catalog["left-days"].replace("{n}", "\\d+")}$`);
  for (const form of FORMS) {
    const url = await pageFor("countdown", form);
    for (const time of ["2026-12-07T12:00:00Z", "2031-06-01T12:00:00Z", "2098-12-31T12:00:00Z"]) {
      const { context, page } = await openAt(url, time);
      try {
        assert.match(await leftText(page), days, `${form} ${time}`);
      } finally {
        await context.close();
      }
    }
  }
});

test("countdown: a language tag the browser cannot read and an end before the start break nothing", { skip: noBrowser, timeout: 60000 }, async () => {
  const bad = await openAt(await pageFor("countdown", "line", { lang: "en_US" }), "2099-03-02T09:00:00-04:00");
  try {
    assert.equal(await leftText(bad.page), n(catalog, "left-days", 19));
    assert.deepEqual(bad.errors, []);
  } finally {
    await bad.context.close();
  }
  const swapped = await openAt(await pageFor("countdown", "line", { copy: { "ends-iso": "2099-03-20T09:00-04:00" } }), "2099-03-02T09:00:00-04:00");
  try {
    assert.equal(await leftText(swapped.page), catalog["left-asof"], "the markup stays as it is");
    assert.deepEqual(swapped.errors, []);
  } finally {
    await swapped.context.close();
  }
});

test("countdown: in Portuguese the singular for one and the plural for more, in the words of the markup", { skip: noBrowser, timeout: 120000 }, async () => {
  const pt = {
    "left-asof": "Em 2 de março, faltam 19 dias",
    "left-days": "Faltam {n} dias",
    "left-day": "Falta {n} dia",
    "left-hours": "Faltam {n} horas",
    "left-hour": "Falta {n} hora",
    "left-minutes": "Faltam {n} minutos",
    "left-minute": "Falta {n} minuto",
    "left-now": "Acontecendo agora, até as 15:00",
    "left-passed": "A troca de bicicletas aconteceu em 21 de março de 2099",
  };
  const url = await pageFor("countdown", "line", { lang: "pt-BR", copy: pt });
  for (const [time, words] of CASES({ ...catalog, ...pt })) {
    const { context, page, errors } = await openAt(url, time);
    try {
      assert.equal(await leftText(page), words, time);
      assert.deepEqual(errors, [], time);
    } finally {
      await context.close();
    }
  }
});

test("countdown: a start it cannot read leaves the as-of phrase as it is, with no error", { skip: noBrowser, timeout: 60000 }, async () => {
  const url = await pageFor("countdown", "line", { copy: { "starts-iso": "soon" } });
  const { context, page, errors } = await openAt(url, "2099-03-11T09:00:00-04:00");
  try {
    assert.equal(await leftText(page), catalog["left-asof"]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

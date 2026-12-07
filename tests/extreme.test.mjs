import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { caseGuard, compareBreaks, judgeCase, loadCase, loadsDiffer, memoryNote, openCase, recorder, resourceMemory, runCase, snapshotOf } from "../src/measure/cases.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const DIR = fileURLToPath(new URL("./fixtures/extreme/", import.meta.url));
const fixture = (name) => path.join(DIR, name);
const ROUTED = "http://extreme.example/";
// A test cap, as the measurer's case cap.
const CAP_MS = 15000;
const GROWTH = { growth: 1.3 };

// Serves http://extreme.example/<name> from tests/fixtures/extreme and aborts every other host; file requests
// go on. Every request it sees is logged.
function fixtureRoute(log) {
  return async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    log.push({ method: req.method(), type: req.resourceType(), url: req.url(), host: u.hostname, protocol: u.protocol });
    if (u.protocol === "file:") return route.fallback();
    if (u.hostname !== "extreme.example") return route.abort();
    const file = path.join(DIR, decodeURIComponent(u.pathname.slice(1)));
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, path: file });
  };
}

// The source open (a normal open) and its snapshot; the source context is closed before any case page opens.
// A local server target (served, { routed: false }) opens with no test route.
async function sourceOf(target, width, log = [], { routed = true, memory = resourceMemory() } = {}) {
  const route = routed ? fixtureRoute(log) : null;
  const rec = recorder(memory);
  const page = await openTarget(await sharedBrowser(), target, width, {
    prepare: async (c) => {
      if (route) await c.route("**/*", route);
      await rec.prepare(c);
    },
  });
  try {
    const snap = await snapshotOf(page);
    return { ...snap, url: page.url(), memory, route, log };
  } finally {
    await page.context().close();
  }
}

// The guarded case context, opened as the extreme measurer opens it (bare, noScript, the guard in prepare, the
// first case page loaded by navigate); returns the base page.
async function caseContext(target, width, src, memory = src.memory) {
  const guard = caseGuard(memory);
  const page = await openTarget(await sharedBrowser(), target, width, {
    bare: true,
    noScript: true,
    prepare: async (c) => {
      if (src.route) await c.route("**/*", src.route);
      await guard.install(c);
    },
    navigate: (p) => loadCase(p, src.url, src.html, CAP_MS),
  });
  return { guard, page, context: page.context() };
}

const sources = new Map();
async function cachedSource(name, width) {
  const key = `${name} ${width}`;
  if (!sources.has(key)) sources.set(key, await sourceOf(fixture(name), width));
  return sources.get(key);
}

// One case on a fresh case page, compared with the base read in its own fresh page.
async function caseOf(name, width, kind, params = {}) {
  const src = await cachedSource(name, width);
  const { context, page } = await caseContext(fixture(name), width, src);
  try {
    const base = await runCase(page, "base");
    const kasePage = await openCase(context, src.url, src.html, CAP_MS);
    const kase = await runCase(kasePage, kind, params);
    return { base, kase, cmp: compareBreaks(base.breaks, kase.breaks, kase.injected), page: kasePage };
  } finally {
    await context.close();
  }
}

const nothing = (cmp) =>
  cmp.overflowX === null && cmp.spills.length === 0 && cmp.cut.length === 0 && cmp.lost.length === 0 && cmp.overlaps.length === 0;

test("the snapshot carries rendered content and no script", { skip: noBrowser, timeout: 60000 }, async () => {
  const src = await sourceOf(fixture("script-rendered.html"), 1000);
  assert.ok(src.html.includes("Cotton scarf"), "the list the script filled is in the snapshot");
  assert.ok(src.html.includes("Orders this week"));
  assert.ok(!/<script/i.test(src.html));
  assert.ok(!/\sonload=/i.test(src.html));
  assert.ok(!src.html.includes("lazuli-at-rest"), "the at-rest style is not in the snapshot");
  assert.ok(src.notes.includes("1 font added by script is not in the case pages."), src.notes.join(" | "));
  const { context, page } = await caseContext(fixture("script-rendered.html"), 1000, src);
  try {
    assert.equal(await page.evaluate(() => typeof window.ran), "undefined");
    // A rule inserted through the CSSOM applies in the case page.
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("title")).color), "rgb(200, 0, 0)");
    const before = await page.textContent("#ticker");
    await page.waitForTimeout(1000);
    assert.equal(await page.textContent("#ticker"), before, "the page's setInterval never runs");
  } finally {
    await context.close();
  }
});

test("a case page runs no script and sends only GET for style, font and image", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const target of [fixture("tracked.html"), `${ROUTED}tracked.html`]) {
    const log = [];
    const src = await sourceOf(target, 1000, log);
    assert.ok(!/http-equiv/i.test(src.html), target);
    const mark = log.length;
    const { guard, context, page } = await caseContext(target, 1000, src);
    const requests = [];
    context.on("request", (r) => requests.push({ method: r.method(), type: r.resourceType(), url: r.url() }));
    try {
      const pages = [page, await openCase(context, src.url, src.html, CAP_MS), await openCase(context, src.url, src.html, CAP_MS)];
      for (const p of pages) {
        assert.deepEqual(await p.evaluate(() => [typeof window.ran, typeof window.ranOnload]), ["undefined", "undefined"], target);
        // A beacon fired from the page is blocked and counted.
        assert.equal(await p.evaluate(() => fetch("beacon", { method: "POST", body: "x" }).then(() => "sent", () => "blocked")), "blocked");
      }
      // A form post (submitted here by the test itself, never by the CLI) never navigates.
      await page.evaluate(() => document.forms[0].submit());
      await page.waitForTimeout(1500);
      for (const p of pages) assert.equal(p.url(), src.url, "the refresh and the form post never navigate");
      assert.equal(await page.textContent("h1"), "Account");
      assert.equal(guard.state.byType.fetch, 3, target);
      assert.equal(guard.state.byType.document, 4, "the frame of each case page and the form post are aborted");
      assert.equal(guard.state.byType.script, undefined);
      assert.equal(guard.state.sent, 7);
      assert.ok(guard.state.stops >= 1, "the stop-word image is stopped");
      const beacon = requests.filter((r) => r.url.includes("pixel.gif?ev=view"));
      assert.ok(beacon.length >= 1 && beacon.every((r) => r.method === "GET" && r.type === "image"), JSON.stringify(beacon));
      assert.ok(await page.evaluate(() => [...document.images].some((i) => i.src.includes("pixel.gif") && i.naturalWidth === 1)), "the image beacon passes (from memory)");
      const after = log.slice(mark);
      assert.equal(after.filter((r) => r.type === "document").length, 0, "no case document reaches the route");
      assert.equal(after.filter((r) => r.url.includes("logout")).length, 0, "a stop-word address never leaves");
      assert.ok(after.every((r) => r.method === "GET" && ["stylesheet", "font", "image"].includes(r.type)), JSON.stringify(after));
      assert.ok(log.every((r) => r.protocol === "file:" || r.host === "extreme.example"), "no request reaches another host");
      // The source may load twice (its refresh can land while it is opened); the case pages take every resource the
      // source took from memory and ask for any other at most once.
      const resource = (r) => ["stylesheet", "font", "image"].includes(r.type);
      const taken = new Set(log.slice(0, mark).filter(resource).map((r) => r.url));
      const asked = after.filter(resource).map((r) => r.url);
      assert.ok(asked.every((u) => !taken.has(u)) && new Set(asked).size === asked.length, `each resource reaches the route at most once per width: ${asked}`);
    } finally {
      await context.close();
    }
  }
});

test("a snapshot over the size limit is not taken", { skip: noBrowser, timeout: 60000 }, async () => {
  const route = async (r) => {
    if (new URL(r.request().url()).hostname !== "extreme.example") return r.abort();
    return r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: `<!doctype html><p>${"Linen ".repeat(1_700_000)}</p>` });
  };
  const page = await openTarget(await sharedBrowser(), `${ROUTED}huge.html`, 800, { bare: true, prepare: (c) => c.route("**/*", route) });
  try {
    await assert.rejects(snapshotOf(page), { message: "The page is larger than 10 MB; extreme content was not checked." });
  } finally {
    await page.context().close();
  }
});

test("a page that navigates itself while it is opened is settled again once its new document has loaded", { skip: noBrowser, timeout: 60000 }, async () => {
  // self-reload.html replaces itself 2.5 s after its first load, while the opener still waits on its long animation.
  const page = await openTarget(await sharedBrowser(), fixture("self-reload.html"), 1000);
  try {
    assert.match(page.url(), /self-reload\.html\?again$/);
    assert.equal(await page.textContent("h1"), "Account");
  } finally {
    await page.context().close();
  }
});

test("a page that navigates itself while it is read is read again once its new document has loaded", { skip: noBrowser, timeout: 60000 }, async () => {
  const page = await openTarget(await sharedBrowser(), fixture("clean.html"), 1000, { bare: true });
  try {
    let reads = 0;
    // The first snapshot read is cut off by the page reloading itself, as a meta refresh landing mid-read does: the
    // read waits in the page while it reloads, so Playwright reports the destroyed context.
    const moving = new Proxy(page, {
      get: (p, key) =>
        key === "evaluate"
          ? (fn, ...args) => (typeof fn === "string" && fn.includes("snapshotInPage") && reads++ === 0 ? p.evaluate("new Promise(() => location.reload())") : p.evaluate(fn, ...args))
          : typeof p[key] === "function"
            ? p[key].bind(p)
            : p[key],
    });
    const snap = await snapshotOf(moving);
    assert.equal(reads, 2);
    assert.match(snap.html, /<title>Clean page<\/title>/);
    assert.equal(await page.evaluate(() => document.getElementById("lazuli-at-rest")), null, "the at-rest style is gone");
  } finally {
    await page.context().close();
  }
});

test("a page that is not a case page is closed and counted",{ skip: noBrowser, timeout: 60000 }, async () => {
  const src = await sourceOf(fixture("tracked.html"), 1000);
  const { guard, context } = await caseContext(fixture("tracked.html"), 1000, src);
  try {
    const stray = await context.newPage();
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(stray.isClosed(), true);
    assert.equal(guard.state.windows, 1);
  } finally {
    await context.close();
  }
});

test("the shadow root, canvas and frame are noted", { skip: noBrowser, timeout: 60000 }, async () => {
  const src = await sourceOf(fixture("shadow.html"), 1000);
  assert.ok(src.notes.includes("1 shadow root: its content is not in the snapshot."), src.notes.join(" | "));
  assert.ok(src.notes.includes("1 canvas is blank in the case pages."));
  assert.ok(src.notes.includes("1 frame is empty in the case pages."));
});

test("a case page keeps the target's URL and its web font", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const target of [fixture("tracked.html"), `${ROUTED}tracked.html`]) {
    const src = await sourceOf(target, 1000);
    const { context, page } = await caseContext(target, 1000, src);
    try {
      const kase = await openCase(context, src.url, src.html, CAP_MS);
      for (const p of [page, kase]) {
        assert.equal(await p.evaluate(() => location.href), src.url);
        assert.equal(await p.evaluate(() => document.fonts.check('16px "Lazuli Test"')), true, target);
        assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector("h1")).color), "rgb(10, 20, 30)");
      }
    } finally {
      await context.close();
    }
  }
});

test('growth lengthens "Pending" past 1.3 times and cuts it', { skip: noBrowser, timeout: 60000 }, async () => {
  const { cmp, kase } = await caseOf("tight-label.html", 1440, "growth", GROWTH);
  const status = kase.breaks.texts.find((t) => t.selector === "span.status");
  assert.ok(status.text.length >= 10, status.text);
  assert.ok(cmp.cut.some((t) => t.text === "Pending" && t.cut === "cut"), JSON.stringify(cmp.cut));
});

test("long text cuts the badge with an ellipsis and spills the fixed button", { skip: noBrowser, timeout: 60000 }, async () => {
  const { cmp } = await caseOf("tight-label.html", 1440, "long-text");
  assert.ok(cmp.cut.some((t) => t.text === "New arrival" && t.cut === "ellipsis"), JSON.stringify(cmp.cut));
  assert.ok(cmp.spills.some((t) => t.text === "Pay now"), JSON.stringify(cmp.spills));
});

test("long text makes nowrap-nav scroll sideways at 390 px", { skip: noBrowser, timeout: 60000 }, async () => {
  const { cmp, base } = await caseOf("nowrap-nav.html", 390, "long-text");
  assert.equal(base.breaks.overflowX, 0, "the five links fit at 390 px");
  assert.ok(cmp.overflowX > 0, String(cmp.overflowX));
});

test("long text in fixed-card cuts the paragraph and loses the link", { skip: noBrowser, timeout: 60000 }, async () => {
  const { cmp } = await caseOf("fixed-card.html", 1440, "long-text");
  assert.ok(cmp.cut.some((t) => t.text === "Light and cool for summer." && t.cut === "cut"), JSON.stringify(cmp.cut));
  assert.deepEqual(cmp.lost.map((t) => t.text), ["See details"]);
});

test("long text in overlap.html adds one overlap", { skip: noBrowser, timeout: 60000 }, async () => {
  const { cmp } = await caseOf("overlap.html", 1440, "long-text");
  assert.equal(cmp.overlaps.length, 1, JSON.stringify(cmp.overlaps));
  assert.deepEqual(cmp.overlaps[0].map((t) => t.text).sort(), ["New", "Plans"]);
});

test("the base copy marks a word past the edge as bleeding at rest", { skip: noBrowser, timeout: 60000 }, async () => {
  for (const [kind, params] of [["growth", GROWTH], ["long-text", {}]]) {
    const { cmp, base } = await caseOf("bleed-word.html", 1440, kind, params);
    const word = base.breaks.texts.find((t) => t.selector === "h1.word");
    const note = base.breaks.texts.find((t) => t.selector === "p.note");
    assert.equal(word.bleeds, true, JSON.stringify(word));
    assert.equal(note.bleeds, false, JSON.stringify(note));
    assert.equal(cmp.restBleeds, 1, kind);
    // html hides the overflow: no sideways scroll, the grown word runs further past the clipped edge.
    assert.equal(base.breaks.overflowX, null, kind);
    assert.equal(cmp.overflowX, null, kind);
    assert.ok(cmp.clippedX > 0, `${kind}: ${cmp.clippedX}`);
    assert.deepEqual(cmp.wide, [{ id: word.id, selector: "h1.word", text: "2026", bleedsAtRest: true }], kind);
    assert.deepEqual([...cmp.spills, ...cmp.cut, ...cmp.lost, ...cmp.overlaps.flat()], [], `${kind}: ${JSON.stringify(cmp)}`);
  }
});

test("a word past the edge on a page that scrolls sideways at rest does not bleed (the composition gate)", { skip: noBrowser, timeout: 60000 }, async () => {
  const { cmp, base } = await caseOf("bleed-word-scroll.html", 1440, "growth", GROWTH);
  assert.ok(base.breaks.overflowX > 0, "nothing hides the overflow, so the base scrolls sideways");
  assert.deepEqual(base.breaks.texts.map((t) => t.bleeds), [false, false]);
  assert.equal(cmp.restBleeds, 0);
  assert.equal(cmp.restSideways, true);
  assert.deepEqual(cmp.wide.map((t) => [t.selector, t.bleedsAtRest]), [["h1.word", false]]);
});

test("a decorative price past the edge counts as a rest bleed and is never changed", { skip: noBrowser, timeout: 60000 }, async () => {
  const name = path.join("..", "pages", "bleed-decorative.html");
  for (const [kind, params] of [["growth", GROWTH], ["long-text", {}]]) {
    const { cmp, base, kase } = await caseOf(name, 1440, kind, params);
    const price = { selector: "div.price", text: "$ 1290" };
    assert.deepEqual(base.breaks.restDecorative, [price], kind);
    // Read only: the case page holds the price as it was at rest.
    assert.deepEqual(kase.breaks.restDecorative, [price], kind);
    assert.ok(!base.breaks.texts.some((t) => t.selector === "div.price"), "the decorative price is not a kept text");
    assert.equal(base.breaks.texts.find((t) => t.selector === "p.lede")?.bleeds, false, JSON.stringify(base.breaks.texts));
    assert.equal(cmp.restBleeds, 1, kind);
    assert.equal(cmp.restSideways, false, kind);
    // A decorative rest bleed never makes a breaking element count as bleeding.
    assert.deepEqual(cmp.cut.map((t) => [t.selector, t.bleedsAtRest]), [["p.lede", false]], `${kind}: ${JSON.stringify(cmp)}`);
  }
});

test("hidden content is never reported", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const [kind, params] of [["growth", GROWTH], ["long-text", {}], ["empty", {}], ["one", {}], ["many", {}]]) {
    const { cmp, kase } = await caseOf("hidden.html", 1440, kind, params);
    assert.ok(nothing(cmp), `${kind}: ${JSON.stringify(cmp)}`);
    // The tags are inline-block chips, not list items (items are block-level).
    if (kind === "many") assert.equal(kase.injected.lists, 1, "the feed is the only list");
  }
});

test("clean.html reports nothing for growth and long text at 1440 and 390 px", { skip: noBrowser, timeout: 120000 }, async () => {
  for (const width of [1440, 390]) {
    for (const [kind, params] of [["growth", GROWTH], ["long-text", {}]]) {
      const { cmp } = await caseOf("clean.html", width, kind, params);
      assert.ok(nothing(cmp), `${kind} at ${width}: ${JSON.stringify(cmp)}`);
    }
  }
});

test("empty, one and many find the card list and not the nav list", { skip: noBrowser, timeout: 120000 }, async () => {
  const src = await cachedSource("clean.html", 1440);
  const { context } = await caseContext(fixture("clean.html"), 1440, src);
  try {
    for (const [kind, cards] of [["empty", 0], ["one", 1], ["many", 300]]) {
      const p = await openCase(context, src.url, src.html, CAP_MS);
      const { injected } = await runCase(p, kind);
      assert.equal(injected.lists, 1, kind);
      const counts = await p.evaluate(() => [document.querySelectorAll("ul.cards > li").length, document.querySelectorAll("ul.nav > li").length]);
      assert.deepEqual(counts, [cards, 3], kind);
      if (kind === "empty") assert.equal(injected.removed.length, 9, "three cards with a heading and a paragraph each");
      await p.close();
    }
  } finally {
    await context.close();
  }
});

test("many copies 297 cards and maps their breaks to the original once", { skip: noBrowser, timeout: 120000 }, async () => {
  const clean = await caseOf("clean.html", 1440, "many");
  assert.equal(clean.kase.injected.added, 297);
  const { cmp, base } = await caseOf("many-cut.html", 1440, "many");
  const heading = base.breaks.texts.find((t) => t.text === "Linen shirt");
  const lost = cmp.lost.filter((t) => t.id === heading.id);
  assert.equal(lost.length, 1, JSON.stringify(cmp.lost));
  assert.match(lost[0].text, /^Linen shirt \(\d+ copies\)$/);
  assert.ok([...cmp.lost, ...cmp.cut, ...cmp.spills].every((t) => !t.id.includes("~")), "every break is named by its original");
});

test("compareBreaks drops what the base already had", () => {
  const text = (id, extra = {}) => ({ id, selector: `p.t${id}`, text: `Text ${id}`, spills: false, cut: null, whole: true, ...extra });
  const base = {
    overflowX: 200,
    texts: [text("1", { spills: true }), text("2", { cut: "cut" }), text("3"), text("4"), text("5"), text("6"), text("7")],
    kept: ["1", "2", "3", "4", "5", "6", "7"],
    overlaps: [["3", "4"]],
    rectsCut: false,
    away: [],
  };
  const kase = {
    overflowX: 200.5,
    texts: [
      text("1", { spills: true, text: "Grown 1" }), text("2", { cut: "cut" }), text("3", { spills: true }), text("3~c1", { spills: true }),
      text("3~c2", { spills: true }), text("4", { cut: "ellipsis" }), text("6"),
    ],
    kept: ["1", "2", "3", "3~c1", "3~c2", "4", "6"],
    overlaps: [["3", "4"], ["4", "6"], ["3~c1", "4"]],
    rectsCut: false,
    away: ["5", "7"],
  };
  const out = compareBreaks(base, kase, { removed: ["7"] });
  assert.equal(out.overflowX, null, "half a pixel is within the slack");
  assert.deepEqual(out.wide, [], "no sideways scroll, no wide list");
  assert.deepEqual(out.spills, [{ id: "3", selector: "p.t3", text: "Text 3 (2 copies)", bleedsAtRest: false }]);
  assert.deepEqual(out.cut, [{ id: "4", selector: "p.t4", text: "Text 4", bleedsAtRest: false, cut: "ellipsis" }]);
  assert.deepEqual(out.lost.map((t) => t.id), ["5"], "7 was removed by the case");
  assert.equal(out.overlaps.length, 1, "3 and 4 overlapped in the base, copy included");
  assert.deepEqual(out.overlaps[0].map((t) => t.text), ["Text 4", "Text 6"]);
  // A member whose line boxes were not all read is not compared.
  const partial = compareBreaks(base, { ...kase, texts: kase.texts.map((t) => (t.id === "4" ? { ...t, whole: false } : t)) }, { removed: [] });
  assert.equal(partial.overlaps.length, 0);
  assert.equal(compareBreaks(base, { ...kase, overflowX: 260 }).overflowX, 60);
  // The wide list names the texts past the right edge in the case, through their original, with the base's
  // bleed at rest; a reading with no bleed fields (an older page library) gives no count.
  const bleeding = { ...base, texts: base.texts.map((t) => ({ ...t, bleeds: t.id === "6" })) };
  const wideCase = { ...kase, overflowX: 260, texts: kase.texts.map((t) => ({ ...t, pastRight: ["3~c1", "6"].includes(t.id) })) };
  const wide = compareBreaks(bleeding, wideCase);
  assert.deepEqual(wide.wide, [
    { id: "3", selector: "p.t3", text: "Text 3 (1 copy)", bleedsAtRest: false },
    { id: "6", selector: "p.t6", text: "Text 6", bleedsAtRest: true },
  ]);
  assert.equal(wide.restBleeds, 1);
  assert.equal(compareBreaks(base, kase).restBleeds, null);
});

test("compareBreaks on a page that hides its sideways overflow: no scroll, the clipped extent, only texts newly past the edge", () => {
  const text = (id, extra = {}) => ({ id, selector: `p.t${id}`, text: `Text ${id}`, spills: false, cut: null, whole: true, bleeds: false, pastRight: false, ...extra });
  const base = {
    overflowX: null,
    clippedX: 80,
    texts: [text("1", { bleeds: true, pastRight: true, right: 1520 }), text("2", { bleeds: true, pastRight: true, right: 1500 }), text("3", { right: 900 })],
    kept: ["1", "2", "3"],
    overlaps: [],
    rectsCut: false,
    away: [],
  };
  const kase = {
    ...base,
    clippedX: 400,
    texts: [text("1", { pastRight: true, right: 1840 }), text("2", { pastRight: true, right: 1500 }), text("3", { pastRight: true, right: 1600 })],
  };
  const out = compareBreaks(base, kase);
  assert.equal(out.overflowX, null, "the page cannot scroll sideways");
  assert.equal(out.clippedX, 320);
  // 1 runs further past the edge, 3 is newly past it, 2 was past it at rest and did not move.
  assert.deepEqual(out.wide.map((t) => t.id), ["1", "3"]);
  assert.equal(compareBreaks(base, { ...kase, clippedX: 80.5 }).clippedX, null, "half a pixel is within the slack");
});

test("a case that loaded fonts or images differently from the base is told apart", () => {
  const breaks = (fonts, brokenImages, kept = ["1", "2"]) => ({ fonts, brokenImages, kept });
  const face = "Lazuli Test 400 normal 100%";
  assert.equal(loadsDiffer(breaks([`${face}: loaded`], []), breaks([`${face}: loaded`], [])), false);
  assert.equal(loadsDiffer(breaks([`${face}: loaded`], []), breaks([`${face}: error`], [])), true);
  assert.equal(loadsDiffer(breaks([`${face}: loaded`], []), breaks([], [])), false, "a face never asked for is no difference");
  assert.equal(loadsDiffer(breaks([], []), breaks([], ["2"])), true);
  assert.equal(loadsDiffer(breaks([], ["2"]), breaks([], ["2", "2~c1"], ["1", "2", "2~c1"])), false, "a copy of a broken image is the same image");
  assert.equal(loadsDiffer(breaks([], ["2"]), breaks([], [], ["1"])), false, "an image the case removed is no difference");
});

test("two runs give the same case readings", { skip: noBrowser, timeout: 60000 }, async () => {
  const a = await caseOf("fixed-card.html", 1440, "long-text");
  const b = await caseOf("fixed-card.html", 1440, "long-text");
  assert.deepEqual(a.kase.breaks, b.kase.breaks);
  assert.deepEqual(a.cmp, b.cmp);
});

// A local server for the redirect and memory tests: old.css answers 302 to new.css, old-stop.css
// answers 302 to logout.css, big.css is a stylesheet of about 6 KB, latin.html is ISO-8859-1. hits lists
// every path asked for.
async function redirectServer() {
  const hits = [];
  const red = "h1 { color: rgb(200, 0, 0); }";
  const pages = {
    "/page.html": '<!doctype html><html><head><link rel="stylesheet" href="/old.css"></head><body><h1>Redirected style</h1></body></html>',
    "/stop.html": '<!doctype html><html><head><link rel="stylesheet" href="/old-stop.css"></head><body><h1>Stopped style</h1></body></html>',
    "/big.html": '<!doctype html><html><head><link rel="stylesheet" href="/big.css"></head><body><h1>Big style</h1><p class="note">A short line.</p></body></html>',
  };
  const server = http.createServer((req, res) => {
    const p = req.url.split("?")[0];
    hits.push(p);
    if (p === "/old.css") return res.writeHead(302, { location: "/new.css" }).end();
    if (p === "/old-stop.css") return res.writeHead(302, { location: "/logout.css" }).end();
    if (p === "/new.css" || p === "/logout.css") return res.writeHead(200, { "content-type": "text/css" }).end(red);
    if (p === "/big.css") return res.writeHead(200, { "content-type": "text/css" }).end(`${red}\n/* ${"x".repeat(6000)} */`);
    if (p === "/latin.html") {
      return res
        .writeHead(200, { "content-type": "text/html" })
        .end(Buffer.from('<!doctype html><html><head><meta charset="iso-8859-1"></head><body><h1>Promoção de verão</h1></body></html>', "latin1"));
    }
    if (pages[p]) return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(pages[p]);
    return res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, hits, close: () => new Promise((r) => server.close(r)) };
}

const h1Color = (p) => p.evaluate(() => getComputedStyle(document.querySelector("h1")).color);

test("a redirected stylesheet styles the base and every later case page, with no request after the first", { skip: noBrowser, timeout: 90000 }, async () => {
  const srv = await redirectServer();
  try {
    const target = `${srv.base}/page.html`;
    const src = await sourceOf(target, 1000, [], { routed: false });
    assert.equal(src.html.includes("Redirected style"), true);
    // Kept from the source open: the final response under the address asked for.
    let mark = srv.hits.length;
    let { guard, context, page } = await caseContext(target, 1000, src);
    try {
      const pages = [page, await openCase(context, src.url, src.html, CAP_MS), await openCase(context, src.url, src.html, CAP_MS)];
      for (const p of pages) assert.equal(await h1Color(p), "rgb(200, 0, 0)");
      assert.deepEqual(srv.hits.slice(mark), [], "every case page is served from memory");
      assert.equal(guard.state.fromMemory, 3);
    } finally {
      await context.close();
    }
    // Not kept by the source (a fresh memory): the first case page passes each hop once, the later ones are
    // served from memory.
    mark = srv.hits.length;
    ({ guard, context, page } = await caseContext(target, 1000, src, resourceMemory()));
    try {
      const pages = [page, await openCase(context, src.url, src.html, CAP_MS), await openCase(context, src.url, src.html, CAP_MS)];
      for (const p of pages) assert.equal(await h1Color(p), "rgb(200, 0, 0)");
      assert.deepEqual(srv.hits.slice(mark), ["/old.css", "/new.css"]);
      assert.equal(guard.state.passed, 2);
      assert.equal(guard.state.fromMemory, 2);
    } finally {
      await context.close();
    }
  } finally {
    await srv.close();
  }
});

test("a redirect to a stop-word address is blocked", { skip: noBrowser, timeout: 90000 }, async () => {
  const srv = await redirectServer();
  try {
    const target = `${srv.base}/stop.html`;
    const src = await sourceOf(target, 1000, [], { routed: false });
    for (const memory of [src.memory, resourceMemory()]) {
      const mark = srv.hits.length;
      const { guard, context, page } = await caseContext(target, 1000, src, memory);
      try {
        assert.notEqual(await h1Color(page), "rgb(200, 0, 0)", "the redirected sheet is not applied");
        assert.ok(guard.state.stops >= 1);
        assert.ok(!srv.hits.slice(mark).includes("/logout.css"), "the stop-word hop never leaves");
        assert.deepEqual(guard.unserved(page), [`${srv.base}/old-stop.css`]);
      } finally {
        await context.close();
      }
    }
  } finally {
    await srv.close();
  }
});

test("a stylesheet over a lowered memory limit makes the case unreliable, with no breaks", { skip: noBrowser, timeout: 90000 }, async () => {
  const srv = await redirectServer();
  try {
    const target = `${srv.base}/big.html`;
    const memory = resourceMemory(1000);
    const src = await sourceOf(target, 1000, [], { routed: false, memory });
    assert.equal(memoryNote(memory), "Styles, fonts and images past 0.001 MB were not kept for the case pages; some may be missing there.");
    const { guard, context, page } = await caseContext(target, 1000, src);
    try {
      const base = await runCase(page, "base");
      const kasePage = await openCase(context, src.url, src.html, CAP_MS);
      const kase = await runCase(kasePage, "growth", GROWTH);
      assert.equal(await h1Color(page), "rgb(200, 0, 0)", "the base page got the sheet once");
      assert.notEqual(await h1Color(kasePage), "rgb(200, 0, 0)");
      const missing = [...guard.unserved(page), ...guard.unserved(kasePage)];
      const verdict = judgeCase(base.breaks, kase.breaks, kase.injected, { caseWords: "growth", missing });
      assert.equal(verdict.breaks, null);
      assert.equal(verdict.note, `The growth case could not be checked: the stylesheet ${srv.base}/big.css could not be loaded in its case pages, so its breaks are not reported.`);
      // Without the guard's list, the stylesheet comparison alone tells the pages apart.
      assert.equal(loadsDiffer(base.breaks, kase.breaks), true);
    } finally {
      await context.close();
    }
  } finally {
    await srv.close();
  }
});

test("a page in another charset keeps its text in the case pages", { skip: noBrowser, timeout: 60000 }, async () => {
  const srv = await redirectServer();
  try {
    const target = `${srv.base}/latin.html`;
    const src = await sourceOf(target, 1000, [], { routed: false });
    const { context, page } = await caseContext(target, 1000, src);
    try {
      assert.equal(await page.textContent("h1"), "Promoção de verão");
    } finally {
      await context.close();
    }
  } finally {
    await srv.close();
  }
});

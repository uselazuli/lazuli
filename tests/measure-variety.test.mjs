import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { measureVariety, decideGlow, varietyData } from "../src/measure/variety.mjs";
import { MEASURERS, needsThreshold } from "../src/measure/registry.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

async function measure(name, width = 1440) {
  const file = fileURLToPath(new URL(`./fixtures/variety/${name}.html`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await measureVariety(page, {});
  } finally {
    await page.context().close();
  }
}

const MARKERS = varietyData().markers;
const IDS = ["violet-glow", "masked-dots", "pill-hero", "tilted-product", "faded-marquee", "pricing-trio", "same-entrance", "shimmer-heading", "border-beams", "animated-bento"];

test("the variety measurer is registered with its three ids, none needing a threshold, before forms", () => {
  const m = MEASURERS.find((x) => x.name === "variety");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, ["variety.fingerprint", "variety.markers", "variety.frozen"]);
  assert.deepEqual(m.thresholdIds, []);
  for (const id of m.ids) assert.equal(needsThreshold(id), false, id);
  const names = MEASURERS.map((x) => x.name);
  assert.ok(names.indexOf("variety") < names.indexOf("forms"));
});

test("the markers come from the data file, in its order", () => {
  assert.deepEqual(MARKERS.map((m) => m.id), IDS);
});

for (const id of IDS) {
  test(`the ${id} fixture reads its marker and only it`, { skip: noBrowser }, async () => {
    const r = await measure(id);
    assert.deepEqual(r.markers.map((m) => m.id), [id], JSON.stringify(r.markers));
    const read = r.markers[0];
    assert.equal(read.name, MARKERS.find((m) => m.id === id).name);
    assert.ok(typeof read.at === "string" && read.at.length > 0);
  });
}

// Each fixture with the one thing that makes it a marker taken away (a script run on the page before reading).
const UNDO = {
  "violet-glow": "document.body.style.background = '#f4f4f4'",
  "masked-dots": "document.head.insertAdjacentHTML('beforeend', '<style>.top::before { mask-image: none !important; -webkit-mask-image: none !important; }</style>')",
  "pill-hero": "document.querySelector('.top').insertAdjacentHTML('beforeend', '<a class=\"btn\" href=\"#more\">More</a>')",
  "tilted-product": "document.querySelector('.shot').style.transform = 'none'",
  "faded-marquee": "document.querySelector('.marquee').style.maskImage = 'none'; document.querySelector('.marquee').style.webkitMaskImage = 'none'",
  "pricing-trio": "document.querySelector('.featured').className = 'plan'",
  "same-entrance": "document.querySelector('section').style.animation = 'none'",
  "shimmer-heading": "document.querySelector('.grad').removeAttribute('class')",
  "border-beams": "document.querySelector('.tile').removeAttribute('class')",
  "animated-bento": "for (const o of [...document.querySelectorAll('.orb')].slice(0, 2)) o.removeAttribute('class')",
};

for (const id of IDS) {
  test(`the ${id} fixture without its defining part reads no marker`, { skip: noBrowser }, async () => {
    const file = fileURLToPath(new URL(`./fixtures/variety/${id}.html`, import.meta.url));
    const page = await openTarget(browser, file, 1440);
    try {
      await page.evaluate(UNDO[id]);
      const r = await measureVariety(page, {});
      assert.deepEqual(r.markers, [], JSON.stringify(r.markers));
    } finally {
      await page.context().close();
    }
  });
}

test("the clean fixture reads no marker, and its sequence, pairs, hero, fonts and surfaces", { skip: noBrowser }, async () => {
  const r = await measure("clean");
  assert.deepEqual(r.markers, []);
  assert.deepEqual(r.sequence, ["hero:split", "proof:default", "cta:quiet"]);
  assert.deepEqual(r.elements, ["button:solid", "card"]);
  assert.equal(r.hero, "split");
  assert.deepEqual(r.fonts, { display: { declared: "Georgia", named: true }, text: { declared: "Arial", named: true } });
  // Three cards at 12 px with a shadow, the note at 4 px with a 2 px border; full-bleed sections and buttons are not surfaces.
  assert.equal(r.frozen.surfaces, 4);
  assert.deepEqual(r.frozen.radii, [4, 12]);
  assert.equal(r.frozen.oneRadius, false);
  assert.equal(r.frozen.hairline, false);
  assert.equal(r.frozen.elevation, true);
});

test("the frozen fixture reads one radius, hairline borders on every surface and no elevation", { skip: noBrowser }, async () => {
  const r = await measure("frozen");
  assert.deepEqual(r.markers, []);
  assert.equal(r.frozen.surfaces, 3);
  assert.deepEqual(r.frozen.radii, [8]);
  assert.equal(r.frozen.oneRadius, true);
  assert.equal(r.frozen.hairline, true);
  assert.equal(r.frozen.elevation, false);
  // No data-piece: no sequence, no hero; no data-element: no pairs.
  assert.deepEqual(r.sequence, []);
  assert.equal(r.hero, null);
  assert.deepEqual(r.elements, []);
});

test("the glow decision reads the ground lightness, the chroma, the hue range and the alpha from the data", () => {
  const glow = (rgba) => ({ selector: "div.glow", colors: [rgba] });
  const dark = [11, 11, 18];
  // #7c3aed: hue about 305, chroma about 99.
  assert.ok(decideGlow({ ground: dark, glows: [glow([124, 58, 237, 0.55])] }));
  // On a light ground: no marker.
  assert.equal(decideGlow({ ground: [250, 250, 250], glows: [glow([124, 58, 237, 0.55])] }), null);
  // Fuchsia #c026d3 (hue about 323) and sky #0ea5e9 (about 249) sit outside violet-to-blue.
  assert.equal(decideGlow({ ground: dark, glows: [glow([192, 38, 211, 1])] }), null);
  assert.equal(decideGlow({ ground: dark, glows: [glow([14, 165, 233, 1])] }), null);
  // Nearly transparent, or grayish: no marker.
  assert.equal(decideGlow({ ground: dark, glows: [glow([124, 58, 237, 0.05])] }), null);
  assert.equal(decideGlow({ ground: dark, glows: [glow([90, 90, 110, 1])] }), null);
});

// Read a fixture after a page script has changed it.
async function measureAfter(name, script) {
  const file = fileURLToPath(new URL(`./fixtures/variety/${name}.html`, import.meta.url));
  const page = await openTarget(browser, file, 1440);
  try {
    await page.evaluate(script);
    return await measureVariety(page, {});
  } finally {
    await page.context().close();
  }
}

test("the glow ground is the background behind the first heading: a dark wrapper on a white body reads the marker", { skip: noBrowser }, async () => {
  const r = await measure("violet-glow-main");
  assert.deepEqual(r.markers.map((m) => m.id), ["violet-glow"], JSON.stringify(r.markers));
  assert.match(r.markers[0].at, /on a ground of #0b0b12$/);
  const light = await measureAfter("violet-glow-main", "document.querySelector('main').style.background = '#f4f4f4'");
  assert.deepEqual(light.markers, [], JSON.stringify(light.markers));
});

test("a hidden hero is not the hero, and a hidden section is not in the sequence", { skip: noBrowser }, async () => {
  const r = await measureAfter(
    "clean",
    "document.body.insertAdjacentHTML('afterbegin', '<section data-piece=\"hero\" data-layout=\"bleed\" hidden><h1>Hidden</h1></section>')",
  );
  assert.equal(r.hero, "split");
  assert.deepEqual(r.sequence, ["hero:split", "proof:default", "cta:quiet"]);
});

test("same-entrance skips hidden sections", { skip: noBrowser }, async () => {
  const r = await measureAfter("same-entrance", "document.body.insertAdjacentHTML('beforeend', '<section style=\"display: none; animation: none\"><h2>Later</h2></section>')");
  assert.deepEqual(r.markers.map((m) => m.id), ["same-entrance"], JSON.stringify(r.markers));
});

test("same-entrance counts only a nonzero-duration animation or transition of opacity or transform", { skip: noBrowser }, async () => {
  const style = (css) => `document.head.insertAdjacentHTML('beforeend', '<style>section { ${css} }</style>')`;
  const ids = async (css) => (await measureAfter("same-entrance", style(css))).markers.map((m) => m.id);
  // A transition of opacity with a duration is an entrance.
  assert.deepEqual(await ids("animation: none !important; transition: opacity 300ms"), ["same-entrance"]);
  assert.deepEqual(await ids("animation: none !important; transition: all 300ms"), ["same-entrance"]);
  // A transition of another property, or of zero duration, is not.
  assert.deepEqual(await ids("animation: none !important; transition: background-color 300ms"), []);
  assert.deepEqual(await ids("animation: none !important; transition: opacity 0s"), []);
  assert.deepEqual(await ids("animation: none !important; transition: background-color 300ms, opacity 0s"), []);
  // Two transitions of the same properties are told apart by the duration of each property, not of the first alone.
  assert.deepEqual(await ids("animation: none !important; transition: opacity 300ms, transform 600ms } section:nth-of-type(2n) { transition: opacity 300ms, transform 200ms"), []);
  // An animation of zero duration, or one whose keyframes change only the color, is not.
  assert.deepEqual(await ids("animation: rise 0s both !important"), []);
  const tint = "document.head.insertAdjacentHTML('beforeend', '<style>@keyframes tint { from { color: #c00; } to { color: #1c1c1c; } } section { animation: tint 300ms both !important; }</style>')";
  assert.deepEqual((await measureAfter("same-entrance", tint)).markers, []);
});

test("same-entrance says when the keyframes of an animation sit in a sheet from another origin it cannot read", { skip: noBrowser }, async () => {
  const http = await import("node:http");
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const sheet = "@keyframes rise { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }";
  const server = http.createServer((req, res) => res.writeHead(200, { "content-type": "text/css" }).end(sheet));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-variety-"));
  try {
    const html = (await fs.readFile(fileURLToPath(new URL("./fixtures/variety/same-entrance.html", import.meta.url)), "utf8"))
      .replace(/ +@keyframes rise[^\n]*\n/, "")
      .replace("both;", ";")
      .replace("</style>", `</style>\n<link rel="stylesheet" href="http://127.0.0.1:${server.address().port}/rise.css">`);
    const file = path.join(dir, "page.html");
    await fs.writeFile(file, html);
    const page = await openTarget(browser, file, 1440);
    try {
      // The entrances have finished, so only the sheet could say what they moved.
      await page.waitForFunction(() => document.getAnimations().length === 0);
      const r = await measureVariety(page, {});
      assert.deepEqual(r.markers, []);
      assert.ok(r.notes.includes("The keyframes of 4 animations are in a style sheet from another origin, which the page cannot read, so same-entrance did not compare them."), JSON.stringify(r.notes));
    } finally {
      await page.context().close();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(dir, { recursive: true, force: true });
  }
});

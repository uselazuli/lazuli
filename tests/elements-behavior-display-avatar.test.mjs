// The behavior of the scripted display elements (the avatar), in a real browser: the avatar shows its initials when
// its photo cannot load (with the script, and with no script), keeps its name, and the group reads its overflow.
// Each page holds the element alone in the Swiss look on the synthetic Brand, with the classic runtime and the
// element script, as visual-check builds it.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-d1-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; extra markup (filled already) can follow it inside the same main.
async function pageFor(id, form, { extra = "" } = {}) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  let html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  if (extra) html = html.replace("\n</main>", `\n${extra}\n</main>`);
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, script = true } = {}) {
  const context = await (await sharedBrowser()).newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: reduced ? "reduce" : "no-preference",
    javaScriptEnabled: script,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

const BROKEN =
  '<span id="broken" data-element="avatar" data-form="single" data-size="m" role="img" aria-label="Ines Duarte"><span data-part="initials" aria-hidden="true">ID</span><img data-part="photo" src="no-such-photo.png" alt="" data-initials="ID"></span>';

// The box the photo paints on the page (0 when it draws nothing) and whether the initials are drawn.
const faceState = (page, sel) =>
  page.evaluate((s) => {
    const face = document.querySelector(s);
    const img = face.querySelector('[data-part="photo"]');
    const initials = face.querySelector('[data-part="initials"]');
    const box = img ? img.getBoundingClientRect() : { width: 0, height: 0 };
    const ini = getComputedStyle(initials);
    return {
      state: face.getAttribute("data-state"),
      photoArea: img && getComputedStyle(img).display !== "none" && img.complete && img.naturalWidth > 0 ? box.width * box.height : 0,
      photoDrawn: img ? getComputedStyle(img).display !== "none" : false,
      initials: ini.display !== "none" && ini.visibility !== "hidden" && Number(ini.opacity) > 0 && initials.getBoundingClientRect().width > 0,
    };
  }, sel);

test("avatar: a photo that loads covers the initials; one that fails gets data-state=fallback and shows the initials", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("avatar", "single", { extra: BROKEN }));
  try {
    await page.waitForFunction(() => document.getElementById("broken").getAttribute("data-state") === "fallback", null, { timeout: 5000 });
    const ok = await faceState(page, '[data-element="avatar"]:not(#broken)');
    assert.equal(ok.state, null, "a photo that loads leaves no state");
    assert.ok(ok.photoArea > 0, "the photo is drawn");
    const broken = await faceState(page, "#broken");
    assert.equal(broken.state, "fallback");
    assert.equal(broken.photoDrawn, false, "the broken photo is hidden");
    assert.equal(broken.initials, true, "the initials show");
    // A new src that loads clears the fallback: the photo covers the initials again.
    await page.evaluate(() => {
      document.querySelector("#broken img").src = document.querySelector('[data-element="avatar"]:not(#broken) img').src;
    });
    await page.waitForFunction(() => !document.getElementById("broken").hasAttribute("data-state"), null, { timeout: 5000 });
    assert.ok((await faceState(page, "#broken")).photoArea > 0, "a photo that loads later is drawn");
    const names = await page.evaluate(() => [...document.querySelectorAll('[data-element="avatar"]')].map((e) => [e.getAttribute("role"), e.getAttribute("aria-label")]));
    assert.deepEqual(names[1], ["img", "Ines Duarte"]);
    assert.equal(names[0][0], "img");
    assert.ok(names[0][1].length > 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("avatar with no script: a broken photo with empty alt shows the initials, not the broken-image icon", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("avatar", "single", { extra: BROKEN }), { script: false });
  try {
    const { shot, initials } = await page.evaluate(() => {
      const face = document.getElementById("broken");
      const ini = face.querySelector('[data-part="initials"]').getBoundingClientRect();
      return { shot: face.getAttribute("data-state"), initials: ini.width > 0 && ini.height > 0 };
    });
    assert.equal(shot, null, "no script ran");
    assert.equal(initials, true);
    // The pixels of the face are the initials, not a broken-image icon: the same face, in the same place, looks the
    // same once its img is removed.
    const a = await page.locator("#broken").screenshot();
    await page.evaluate(() => document.querySelector("#broken img").remove());
    const b = await page.locator("#broken").screenshot();
    assert.ok(a.equals(b), "the broken photo draws nothing");
  } finally {
    await context.close();
  }
});

test("avatar group: a named list of faces, each an image with a name, and the overflow read in words", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("avatar", "group"));
  try {
    const info = await page.evaluate(() => {
      const root = document.querySelector('[data-element="avatar"]');
      const faces = [...root.querySelectorAll('[data-part="face"]')];
      const more = root.querySelector('[data-part="more"]');
      return {
        tag: root.tagName,
        role: root.getAttribute("role"),
        label: root.getAttribute("aria-label"),
        items: root.querySelectorAll(":scope > li").length,
        faces: faces.map((f) => [f.getAttribute("role"), f.getAttribute("aria-label")]),
        moreText: more.textContent,
        moreShown: more.querySelector('[aria-hidden="true"]').textContent,
      };
    });
    assert.equal(info.tag, "UL");
    assert.equal(info.role, "list");
    assert.ok(info.label.length > 0);
    assert.equal(info.items, info.faces.length + 1);
    assert.ok(info.faces.length >= 3);
    for (const [role, name] of info.faces) {
      assert.equal(role, "img");
      assert.ok(name.length > 0);
    }
    assert.match(info.moreShown, /^\+\d+$/);
    assert.ok(info.moreText.length > info.moreShown.length, "the overflow carries words for assistive technology");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

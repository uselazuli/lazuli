// How three display elements answer the look, in a real browser: the keyboard keys are rounded squares with a ledge
// darker than their face in both schemes, the feature icon's plate on a look with shadows is a paper plate under the
// stamp, flush with the page (no shadow, so it does not read as a key), and not a tile tinted with the action color, and the flip card's turn button carries the turn as its state
// (aria-expanded) with no live region, while with JavaScript off the back is read in order after the front. Each page
// holds the element alone on the synthetic Brand, as visual-check builds it.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-display-looks-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form, in a preset and a scheme.
async function pageFor(id, form, { look = "Swiss", theme = "light" } = {}) {
  const item = byId(id);
  const html = await barePage({ item, form, look: await presetLook(look), theme, rel: "./", scripts: await itemScripts([item]) });
  const file = join(dir, `${id}--${form}--${look}--${theme}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { js = true } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, javaScriptEnabled: js });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors };
}

await copyFonts(dir);

// The mean lightness (0 to 255) of a horizontal band of the first key, read from a screenshot: the face just under
// the label's middle and the ledge just over the key's bottom edge, inside its side borders.
async function keyBands(page) {
  const key = page.locator('[data-element="kbd"] > [data-part="key"]').first();
  const box = await key.boundingBox();
  const { ledge, border } = await key.evaluate((el) => {
    const s = getComputedStyle(el);
    return { ledge: parseFloat(s.paddingBottom) - parseFloat(s.fontSize) * 0.2, border: parseFloat(s.borderBottomWidth) };
  });
  const png = await page.screenshot({ clip: { x: box.x, y: box.y, width: box.width, height: box.height } });
  // The screenshot is read back through a canvas in a blank page of its own.
  const reader = await page.context().newPage();
  try {
    return await reader.evaluate(
      async ({ src, height, faceY, ledgeY }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const scale = img.height / height;
        const row = (y) => {
          const from = Math.round(img.width * 0.2);
          const { data } = ctx.getImageData(from, Math.round(y * scale), Math.round(img.width * 0.6), 1);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
          return sum / (data.length / 4);
        };
        return { face: row(faceY), ledge: row(ledgeY) };
      },
      { src: `data:image/png;base64,${png.toString("base64")}`, height: box.height, faceY: box.height * 0.15, ledgeY: box.height - border - ledge / 2 },
    );
  } finally {
    await reader.close();
  }
}

// A corner-shape as its keyword. Newer browsers give the computed value as the superellipse it stands for
// (squircle is superellipse(2)), older ones as the keyword; both name one shape, so both read the same here.
const SUPERELLIPSE = { "1": "round", "2": "squircle", "0": "bevel", "-1": "scoop", infinity: "square", "-infinity": "notch" };
const cornerName = (value) => {
  const v = String(value).trim();
  const m = /^superellipse\(\s*([^)\s]+)\s*\)$/.exec(v);
  return m ? (SUPERELLIPSE[m[1]] ?? v) : v;
};

test("cornerName reads both spellings of a corner-shape as one keyword, and a different shape stays different", () => {
  assert.equal(cornerName("squircle"), "squircle");
  assert.equal(cornerName("superellipse(2)"), "squircle");
  assert.equal(cornerName("superellipse(0)"), "bevel");
  assert.equal(cornerName("bevel"), "bevel");
  assert.notEqual(cornerName("superellipse(1)"), "squircle");
  assert.notEqual(cornerName("round"), "squircle");
  assert.notEqual(cornerName("superellipse(3)"), "squircle");
});

test("kbd: on Studio and Tactile the key is a rounded square, never a pill, and on the cut look it keeps the bevel", { skip: noBrowser }, async (t) => {
  for (const look of ["Studio", "Tactile", "Swiss"]) {
    const { context, page } = await open(await pageFor("kbd", "keys", { look }));
    try {
      const corner = await page.locator('[data-element="kbd"] > [data-part="key"]').first().evaluate((el) => ({
        supported: CSS.supports("corner-shape", "squircle"),
        shape: getComputedStyle(el).getPropertyValue("corner-shape"),
      }));
      if (!corner.supported) {
        t.skip("this browser draws no corner-shape");
        return;
      }
      assert.equal(cornerName(corner.shape), "squircle", `${look}: the key's corner is ${corner.shape}`);
    } finally {
      await context.close();
    }
  }
  const { context, page } = await open(await pageFor("kbd", "keys", { look: "Swiss" }));
  try {
    // Swiss with the cut shape: the look's corner is a bevel.
    await page.addStyleTag({ content: ":root { --lz-corner: bevel; --lz-cut: 0.5rem; }" });
    const shape = await page.locator('[data-element="kbd"] > [data-part="key"]').first().evaluate((el) => getComputedStyle(el).getPropertyValue("corner-shape"));
    assert.equal(cornerName(shape), "bevel", `the cut look's corner is ${shape}`);
  } finally {
    await context.close();
  }
});

test("kbd: the ledge is darker than the key's face in the light and the dark scheme", { skip: noBrowser }, async () => {
  const off = [];
  for (const look of ["Studio", "Swiss", "Circuit", "Tactile"]) {
    for (const theme of ["light", "dark"]) {
      const { context, page } = await open(await pageFor("kbd", "keys", { look, theme }));
      try {
        const { face, ledge } = await keyBands(page);
        if (!(ledge < face - 4)) off.push(`${look} ${theme}: face ${face.toFixed(0)}, ledge ${ledge.toFixed(0)}`);
      } finally {
        await context.close();
      }
    }
  }
  assert.deepEqual(off, [], `the ledge is not darker than the face: ${off.join("; ")}`);
});

test("keyboard keys in forced colors: the ledge stays as a heavier bottom border, in a system color", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("kbd", "keys", { look: "Studio" }));
  try {
    await page.emulateMedia({ forcedColors: "active" });
    const w = await page.locator('[data-element="kbd"] > [data-part="key"]').first().evaluate((el) => {
      const s = getComputedStyle(el);
      return { top: parseFloat(s.borderTopWidth), bottom: parseFloat(s.borderBottomWidth) };
    });
    assert.ok(w.bottom > w.top, `bottom border ${w.bottom}px, top ${w.top}px`);
  } finally {
    await context.close();
  }
});

test("feature icon: on a look with shadows the plate is the paper under the stamp, flush with the page, not a tile tinted with the action color", { skip: noBrowser }, async () => {
  for (const look of ["Studio", "Garden", "Tactile"]) {
    for (const theme of ["light", "dark"]) {
      const { context, page } = await open(await pageFor("feature-icon", "plate", { look, theme }));
      try {
        const s = await page.locator('[data-element="feature-icon"]').evaluate((el) => {
          const probe = document.createElement("span");
          probe.style.color = "var(--lz-paper)";
          el.append(probe);
          const paper = getComputedStyle(probe).color;
          probe.remove();
          const cs = getComputedStyle(el);
          return { plate: cs.backgroundColor, paper, shadow: cs.boxShadow };
        });
        assert.equal(s.plate, s.paper, `${look} ${theme}: the plate is ${s.plate}, the paper ${s.paper}`);
        assert.equal(s.shadow, "none", `${look} ${theme}: the plate is raised on ${s.shadow}`);
      } finally {
        await context.close();
      }
    }
  }
});

test("card flip: the turn button carries the turn as aria-expanded, and the card holds no live region", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("card", "flip"));
  try {
    const turn = page.locator('[data-element="card"] [data-part="turn"]');
    assert.equal(await turn.getAttribute("aria-expanded"), "false", "on the front the back is not in view");
    await turn.click();
    assert.equal(await turn.getAttribute("aria-expanded"), "true", "on the back");
    await turn.focus();
    await page.keyboard.press("Enter");
    assert.equal(await turn.getAttribute("aria-expanded"), "false", "back on the front");
    const live = await page.locator('[data-element="card"] :is([aria-live], [role="status"], [role="alert"], [role="log"])').count();
    assert.equal(live, 0, "no live region says the turn a second time");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("card flip with JavaScript off: the back is read in order after the front, and nothing hides it", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("card", "flip"), { js: false });
  try {
    const s = await page.evaluate(() => {
      const el = document.querySelector('[data-element="card"]');
      const front = el.querySelector('[data-part="front"]');
      const back = el.querySelector('[data-part="back"]');
      return {
        order: front.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING,
        hidden: back.closest("[aria-hidden], [inert], [hidden]") !== null,
        visible: back.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        link: back.querySelector('[data-part="back-link"]').checkVisibility(),
      };
    });
    assert.ok(s.order, "the back follows the front in the reading order");
    assert.equal(s.hidden, false);
    assert.equal(s.visible, true);
    assert.equal(s.link, true);
  } finally {
    await context.close();
  }
});

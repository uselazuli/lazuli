// The behavior of the surface elements, in a real browser. Each surface is decoration behind content: its layer is
// hidden from assistive technology, never in the tab order, and never takes the pointer or text selection from the
// words above it. Text over every surface keeps RV2 contrast (4.5 for body text, 3 for large text) against the worst
// pixel under it, read from a screenshot with the text made transparent, in every form, on Swiss, Studio and Circuit,
// light and dark, left to right and right to left, on two Brands: the synthetic one and one whose action sits close
// to its ink in both schemes (and for a moving form at five points of its move). The moving forms (aurora drift,
// beam-lines run) play once when the surface comes into view and end within 1000 ms, delays included, on every motion
// value; under reduced motion and on the still axis nothing moves. grain and halftone draw the kit's own textures.
// Print drops the layers.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BRAND_DIR, barePage, copyFonts, loadItems } from "../scripts/look-pages.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { resolveTheme, tokensCss } from "../src/commands/add.mjs";
import { AXES, kitLook } from "../src/look/load.mjs";
import { resolveLook } from "../src/look/resolve.mjs";
import { drawTexture } from "../src/look/texture.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { motionSeen, watchMotion } from "./helpers/motion.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-surfaces-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);
const SURFACES = ["grain", "halftone", "paper-grid", "mesh", "aurora", "beam-lines"];
const MOVING = { aurora: "drift", "beam-lines": "run" };
const LOOKS = ["Swiss", "Studio", "Circuit"];
const SCHEMES = ["light", "dark"];
const MOTIONS = Object.keys(kitLook().axes.motion);
const ELEMENTS_DIR = fileURLToPath(new URL("../components/elements/", import.meta.url));

// The second Brand: its action sits close to its ink in both schemes (dark action on light paper, light action on
// dark paper), so a surface that tints with the action darkens light paper and lifts dark paper toward the ink.
const NEAR_INK = `# LAZULI.md

## Brand

- Color: ink #15191d
- Color: paper #e8ebee
- Color: action #262d36
- Color: accent #2449a8
- Color: ink dark #e4e7ea
- Color: paper dark #121518
- Color: action dark #d5dbe2
- Color: accent dark #7c9bea
- Font: Lora, serif (display)
- Font: Geist, sans-serif (text)

## Mode

delegate
`;
await mkdir(join(dir, "near-ink"));
await writeFile(join(dir, "near-ink", "LAZULI.md"), NEAR_INK);
const BRANDS = { synthetic: await readLazuliMd(BRAND_DIR), "near-ink": await readLazuliMd(join(dir, "near-ink")) };

// A preset resolved on a Brand, with any axis set otherwise (a motion value, the cut shape).
function lookFor(preset, { brand = "synthetic", ...axes } = {}) {
  const data = kitLook();
  const problems = [];
  const md = BRANDS[brand];
  const theme = resolveTheme(md.brand, undefined, problems);
  assert.ok(theme, problems.join("\n"));
  const set = { ...data.presets[preset], ...axes };
  const look = resolveLook({ axes: set, preset }, { brand: md.brand, theme, problems });
  return { name: preset, axes: Object.fromEntries(AXES.map((a) => [a, set[a]])), css: tokensCss(look) };
}

// One page with the element in a form. still sets the still motion axis; size swaps data-size; rtl sets dir; before
// puts markup above the element; fallback makes the page take the branch for a browser with no corner-shape.
async function pageFor(id, form, { still = false, preset = "Swiss", theme = "light", size, brand, rtl = false, before = "", fallback = false, ...axes } = {}) {
  const item = byId(id);
  assert.ok(item, `no element ${id}`);
  const look = lookFor(preset, { brand, ...axes });
  let html = await barePage({ item, form, look, theme, rel: "./", scripts: await itemScripts([item]) });
  if (still) html = html.replace("<html ", '<html data-lz-motion="still" ');
  if (rtl) html = html.replace("<html ", '<html dir="rtl" ');
  if (size) html = html.replace('data-size="m"', `data-size="${size}"`);
  if (before) html = html.replace('<main class="fixture-family">', `${before}<main class="fixture-family">`);
  if (fallback) html = html.replaceAll("@supports not (corner-shape: bevel)", "@supports (display: block)").replace(/corner-shape:[^;]*;/g, "");
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, script = true, width = 1280 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: script });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

const root = (id) => `[data-element="${id}"]`;
const hideText = (id) => `${root(id)} [data-part="content"], ${root(id)} [data-part="content"] * { color: transparent !important; text-shadow: none !important; }`;
const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

// Reads a box of the page (text made transparent first by the caller) as luminance, and returns what fn computes from
// { lum (Float64Array), width, height } inside the page.
async function readBox(page, box, fn, arg) {
  const png = (await page.screenshot({ clip: box, fullPage: true, animations: "allow" })).toString("base64");
  return page.evaluate(
    async ([data, body, a]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext("2d");
      x.drawImage(img, 0, 0);
      const px = x.getImageData(0, 0, c.width, c.height).data;
      const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const lum = new Float64Array(px.length / 4);
      for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * lin(px[i * 4]) + 0.7152 * lin(px[i * 4 + 1]) + 0.0722 * lin(px[i * 4 + 2]);
      return new Function("d", "a", body)({ lum, width: c.width, height: c.height }, a);
    },
    [png, fn, arg],
  );
}

// The worst contrast between each text part's color and the pixels under it: the text is made transparent, each
// part's box is captured and every pixel's luminance compared with the text color's (WCAG relative luminance). A
// part is large text at 24 px, or at 18.66 px and bold.
async function worstContrast(page, id) {
  const parts = await page.evaluate((sel) => {
    const paint = (css) => {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const x = c.getContext("2d");
      x.fillStyle = css;
      x.fillRect(0, 0, 1, 1);
      return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    return [...document.querySelectorAll(`${sel} [data-part="content"] :is([data-part="title"], [data-part="text"])`)].map((el) => {
      const b = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const size = parseFloat(s.fontSize);
      return {
        part: el.getAttribute("data-part"),
        large: size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700),
        rgb: paint(s.color),
        box: { x: b.x, y: b.y + window.scrollY, width: b.width, height: b.height },
      };
    });
  }, root(id));
  assert.equal(parts.length, 2, `${id}: a title and a text`);
  await page.addStyleTag({ content: hideText(id) });
  const out = [];
  for (const p of parts) {
    const worst = await readBox(
      page,
      p.box,
      `const l = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
       const t = 0.2126 * l(a[0]) + 0.7152 * l(a[1]) + 0.0722 * l(a[2]);
       let min = Infinity;
       for (const v of d.lum) { const r = (Math.max(t, v) + 0.05) / (Math.min(t, v) + 0.05); if (r < min) min = r; }
       return min;`,
      p.rgb,
    );
    out.push({ part: p.part, large: p.large, worst });
  }
  await page.evaluate(() => document.querySelectorAll("style").forEach((s) => s.textContent.includes("transparent !important") && s.remove()));
  return out;
}

// Waits for the moving form's animations to exist (the script starts them once the surface is in view).
const started = (page, id) => page.waitForFunction((sel) => document.querySelector(sel).getAnimations({ subtree: true }).length > 0, root(id), { timeout: 5000 });

// Pauses every animation of the element at a share of its whole run.
const seek = (page, id, share) =>
  page.evaluate(
    ([sel, f]) => {
      for (const a of document.querySelector(sel).getAnimations({ subtree: true })) {
        a.pause();
        a.currentTime = f * a.effect.getComputedTiming().endTime;
      }
    },
    [root(id), share],
  );

for (const id of SURFACES) {
  test(`${id}: text keeps RV2 contrast over the worst pixel under it in every form, on three looks, light and dark, both directions, two Brands`, { skip: noBrowser, timeout: 1200000 }, async () => {
    const item = byId(id);
    assert.ok(item, `no element ${id}`);
    const runs = [];
    for (const brand of Object.keys(BRANDS)) {
      for (const rtl of [false, true]) {
        for (const form of item.forms.map((f) => f.id)) {
          for (const preset of LOOKS) {
            for (const theme of SCHEMES) {
              const sizes = preset === "Swiss" && brand === "synthetic" && !rtl && item.sizes.length > 0 ? item.sizes : [undefined];
              for (const size of sizes) {
                for (const width of [1280, 390]) {
                  const { context, page, errors } = await open(await pageFor(id, form, { preset, theme, size, brand, rtl }), { width });
                  try {
                    const moving = MOVING[id] === form;
                    if (moving) await started(page, id);
                    for (const share of moving ? [0, 0.25, 0.5, 0.75, 1] : [null]) {
                      if (share !== null) await seek(page, id, share);
                      for (const r of await worstContrast(page, id)) {
                        runs.push(r);
                        const need = r.large ? 3 : 4.5;
                        assert.ok(
                          r.worst >= need,
                          `${id} ${form} ${brand} ${rtl ? "rtl" : "ltr"} ${preset} ${theme} size ${size ?? "-"} at ${width}${share === null ? "" : ` at ${share} of the move`}: ${r.part} ${r.worst.toFixed(2)} (needs ${need})`,
                        );
                      }
                    }
                    assert.deepEqual(errors, []);
                  } finally {
                    await context.close();
                  }
                }
              }
            }
          }
        }
      }
    }
    assert.ok(runs.length >= item.forms.length * 2 * 2 * 6 * 2 * 2, `${id}: ${runs.length} readings`);
  });

  test(`${id}: the layer is decoration, hidden from assistive technology, out of the tab order, never over the pointer or the selection`, { skip: noBrowser }, async () => {
    const item = byId(id);
    assert.ok(item, `no element ${id}`);
    const { context, page, errors } = await open(await pageFor(id, item.forms[0].id));
    try {
      const seen = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        const layer = el.querySelector(':scope > [data-part="layer"]');
        const title = el.querySelector('[data-part="title"]');
        const b = title.getBoundingClientRect();
        const hit = document.elementFromPoint(b.x + Math.min(b.width / 2, 40), b.y + b.height / 2);
        const s = getComputedStyle(layer);
        return {
          layer: layer !== null,
          hidden: layer.getAttribute("aria-hidden"),
          pointer: s.pointerEvents,
          select: s.userSelect,
          focusable: el.querySelectorAll('a, button, input, select, textarea, [tabindex], [contenteditable]').length + (el.hasAttribute("tabindex") ? 1 : 0),
          hitContent: hit !== null && hit.closest('[data-part="content"]') !== null,
          box: layer.getBoundingClientRect().width > 0 && layer.getBoundingClientRect().height > 0,
          title: { x: b.x, y: b.y, w: b.width, h: b.height },
        };
      }, root(id));
      assert.equal(seen.layer, true);
      assert.equal(seen.hidden, "true");
      assert.equal(seen.pointer, "none");
      assert.equal(seen.select, "none");
      assert.equal(seen.focusable, 0);
      assert.equal(seen.hitContent, true, "the title is what the pointer meets");
      assert.equal(seen.box, true, "the layer covers the surface");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate((sel) => document.querySelector(sel).contains(document.activeElement), root(id)), false);
      // A drag across the title selects its words.
      const { x, y, w, h } = seen.title;
      await page.mouse.move(x + 2, y + h / 2);
      await page.mouse.down();
      await page.mouse.move(x + w - 2, y + h / 2, { steps: 6 });
      await page.mouse.up();
      assert.ok((await page.evaluate(() => getSelection().toString())).trim().length > 5, "the drag selected the title");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test(`${id}: whole with JavaScript off, and print drops the layer`, { skip: noBrowser }, async () => {
    const item = byId(id);
    assert.ok(item, `no element ${id}`);
    const { context, page } = await open(await pageFor(id, item.forms[0].id), { script: false });
    try {
      const look = () =>
        page.evaluate((sel) => {
          const el = document.querySelector(sel);
          const layer = el.querySelector(':scope > [data-part="layer"]');
          const box = layer.getBoundingClientRect();
          return { layer: getComputedStyle(layer).display !== "none" && box.width > 0 && box.height > 0, title: el.querySelector('[data-part="title"]').checkVisibility({ opacityProperty: true }) };
        }, root(id));
      assert.deepEqual(await look(), { layer: true, title: true });
      await page.emulateMedia({ media: "print" });
      assert.deepEqual(await look(), { layer: false, title: true });
    } finally {
      await context.close();
    }
  });

  test(`${id}: the surface is a size container; in a narrow column the title and the inset shrink with it`, { skip: noBrowser }, async () => {
    const item = byId(id);
    assert.ok(item, `no element ${id}`);
    const { context, page } = await open(await pageFor(id, item.forms[0].id), { width: 1280 });
    try {
      const measure = () =>
        page.evaluate((sel) => {
          const el = document.querySelector(sel);
          const title = el.querySelector('[data-part="title"]');
          return { container: getComputedStyle(el).containerType, size: parseFloat(getComputedStyle(title).fontSize), inset: title.getBoundingClientRect().left - el.getBoundingClientRect().left };
        }, root(id));
      const wide = await measure();
      await page.evaluate((sel) => (document.querySelector(sel).style.inlineSize = "340px"), root(id));
      const narrow = await measure();
      assert.equal(wide.container, "inline-size");
      assert.ok(narrow.size < wide.size, `title ${narrow.size} px in a 340 px column, ${wide.size} px wide`);
      assert.ok(narrow.inset < wide.inset, `inset ${narrow.inset} px in a 340 px column, ${wide.inset} px wide`);
    } finally {
      await context.close();
    }
  });

  test(`${id}: on the cut look with no corner-shape the corners are squared`, { skip: noBrowser }, async () => {
    const item = byId(id);
    assert.ok(item, `no element ${id}`);
    const radius = async (fallback) => {
      const { context, page } = await open(await pageFor(id, item.forms[0].id, { shape: "cut", fallback }));
      try {
        return await page.evaluate((sel) => {
          const s = getComputedStyle(document.querySelector(sel));
          return [s.borderStartStartRadius, s.borderStartEndRadius, s.borderEndStartRadius, s.borderEndEndRadius, s.clipPath];
        }, root(id));
      } finally {
        await context.close();
      }
    };
    const cut = await radius(false);
    assert.ok(cut.slice(0, 4).every((r) => parseFloat(r) > 0), `the cut look rounds its corners to the cut where corner-shape exists: ${cut}`);
    assert.deepEqual(await radius(true), ["0px", "0px", "0px", "0px", "none"]);
  });
}

// The kit's texture of a name, as the SVG text of its tile.
const kitSvg = (name) => decodeURIComponent(drawTexture(name).replace(/^url\("data:image\/svg\+xml,/, "").replace(/"\)$/, ""));
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}=["']([^"']*)["']`))?.[1];

test("grain draws the kit's grain: the same noise, frequency, octaves and stitching, as a fixed tile of the kit's size", async () => {
  const kit = kitSvg("grain");
  const html = await readFile(join(ELEMENTS_DIR, "grain", "grain.html"), "utf8");
  const kitTurb = kit.match(/<feTurbulence[^>]*>/)[0];
  const turb = html.match(/<feTurbulence[^>]*>/)?.[0];
  assert.ok(turb, "the grain draws fractal noise");
  for (const name of ["type", "baseFrequency", "numOctaves", "stitchTiles"]) assert.equal(attr(turb, name), attr(kitTurb, name), name);
  const tileSize = attr(kit.match(/<svg[^>]*>/)[0], "width");
  assert.equal(tileSize, attr(kit.match(/<svg[^>]*>/)[0], "height"));
  const pattern = html.match(/<pattern[^>]*>([\s\S]*?)<\/pattern>/);
  assert.ok(pattern, "the grain is a repeating tile");
  assert.equal(attr(pattern[0], "width"), tileSize);
  assert.equal(attr(pattern[0], "height"), tileSize);
  assert.equal(attr(pattern[0], "patternUnits"), "userSpaceOnUse");
  assert.equal(attr(pattern[0], "patternTransform"), undefined, "the tile is not turned or scaled");
  const tileRect = pattern[1].match(/<rect[^>]*>/)?.[0];
  assert.ok(tileRect && /filter=/.test(tileRect), "the noise is drawn inside the tile");
  assert.equal(attr(tileRect, "width"), tileSize);
  assert.equal(attr(tileRect, "height"), tileSize);
});

test("halftone screens with the kit's halftone: the same tile and dot places", async () => {
  const kit = kitSvg("halftone");
  const html = await readFile(join(ELEMENTS_DIR, "halftone", "halftone.html"), "utf8");
  const tileSize = attr(kit.match(/<svg[^>]*>/)[0], "width");
  const centers = (text) => [...text.matchAll(/<circle[^>]*>/g)].map((m) => `${attr(m[0], "cx")},${attr(m[0], "cy")}`);
  const screen = [...html.matchAll(/<pattern[^>]*>([\s\S]*?)<\/pattern>/g)].find((m) => /<circle/.test(m[1]));
  assert.ok(screen, "the screen is a repeating tile of dots");
  assert.equal(attr(screen[0], "width"), tileSize);
  assert.equal(attr(screen[0], "height"), tileSize);
  assert.equal(attr(screen[0], "patternUnits"), "userSpaceOnUse");
  assert.equal(attr(screen[0], "patternTransform"), undefined, "the tile is not turned or scaled");
  const mine = centers(screen[1]);
  for (const c of centers(kit)) assert.ok(mine.includes(c), `a dot at ${c} as in the kit (the element has ${mine.join(" ")})`);
});

for (const id of ["grain", "halftone"]) {
  test(`${id}: the tile is drawn at its own size (the layer is never scaled)`, { skip: noBrowser }, async () => {
    const item = byId(id);
    for (const size of item.sizes.length > 0 ? item.sizes : [undefined]) {
      const { context, page } = await open(await pageFor(id, item.forms[0].id, { size }));
      try {
        const seen = await page.evaluate((sel) => {
          const el = document.querySelector(sel);
          const layer = el.querySelector(':scope > [data-part="layer"]');
          const a = el.getBoundingClientRect();
          const b = layer.getBoundingClientRect();
          return { scale: getComputedStyle(layer).scale, same: Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1 };
        }, root(id));
        assert.deepEqual(seen, { scale: "none", same: true }, `size ${size ?? "-"}`);
      } finally {
        await context.close();
      }
    }
  });
}

// The mean luminance of the four quarters of the surface, named by start and end, with the words hidden.
async function quarters(page, id) {
  await page.addStyleTag({ content: hideText(id) });
  const { box, rtl } = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const b = el.getBoundingClientRect();
    return { box: { x: b.x, y: b.y + scrollY, width: b.width, height: b.height }, rtl: getComputedStyle(el).direction === "rtl" };
  }, root(id));
  const q = await readBox(
    page,
    box,
    `const s = [0, 0, 0, 0], n = [0, 0, 0, 0];
     for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
       const k = (y < d.height / 2 ? 0 : 2) + (x < d.width / 2 ? 0 : 1);
       s[k] += d.lum[y * d.width + x]; n[k]++;
     }
     return s.map((v, i) => v / n[i]);`,
  );
  const [lt, rt, lb, rb] = q;
  return rtl ? { startTop: rt, endTop: lt, startBottom: rb, endBottom: lb } : { startTop: lt, endTop: rt, startBottom: lb, endBottom: rb };
}

test("halftone: the light corner sits at the start top in both directions, under the words", { skip: noBrowser }, async () => {
  for (const rtl of [false, true]) {
    const { context, page } = await open(await pageFor("halftone", "ramp", { rtl }));
    try {
      const q = await quarters(page, "halftone");
      const where = rtl ? "rtl" : "ltr";
      assert.ok(q.startTop > q.endTop, `${where}: start top ${q.startTop.toFixed(4)} is lighter than end top ${q.endTop.toFixed(4)}`);
      assert.ok(q.startTop > q.endBottom, `${where}: start top ${q.startTop.toFixed(4)} is lighter than end bottom ${q.endBottom.toFixed(4)}`);
    } finally {
      await context.close();
    }
  }
});

test("halftone at 390: no large dots run under the paragraph", { skip: noBrowser }, async () => {
  for (const theme of SCHEMES) {
    const { context, page } = await open(await pageFor("halftone", "ramp", { theme }), { width: 390 });
    try {
      const { box, ground } = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        const b = el.querySelector('[data-part="text"]').getBoundingClientRect();
        return { box: { x: b.x, y: b.y + scrollY, width: b.width, height: b.height }, ground: getComputedStyle(el).backgroundColor };
      }, root("halftone"));
      await page.addStyleTag({ content: hideText("halftone") });
      // The share of the paragraph's pixels that the screen has inked: pixels off the ground by more than a tenth.
      const share = await readBox(
        page,
        box,
        `const g = [...d.lum].sort((p, q) => p - q)[d.lum.length >> 1];
         let inked = 0;
         for (const v of d.lum) if ((Math.max(g, v) + 0.05) / (Math.min(g, v) + 0.05) > 1.1) inked++;
         return inked / d.lum.length;`,
      );
      assert.ok(share < 0.05, `${theme}: ${(share * 100).toFixed(1)}% of the paragraph is over dots (ground ${ground})`);
    } finally {
      await context.close();
    }
  }
});

test("aurora: the curtains differ in lean and in height", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("aurora", "still"));
  try {
    const curtains = await page.evaluate((sel) =>
      [...document.querySelectorAll(`${sel} [data-part="curtain"]`)].map((c) => ({ transform: getComputedStyle(c).transform, height: Math.round(c.getBoundingClientRect().height) })),
    root("aurora"));
    assert.equal(curtains.length, 3);
    assert.equal(new Set(curtains.map((c) => c.transform)).size, 3, `leans: ${curtains.map((c) => c.transform).join(" | ")}`);
    assert.equal(new Set(curtains.map((c) => c.height)).size, 3, `heights: ${curtains.map((c) => c.height).join(", ")}`);
  } finally {
    await context.close();
  }
});

const SPACER = '<div style="block-size: 2400px"></div>';

for (const [id, form] of Object.entries(MOVING)) {
  const still = () => byId(id).forms[0].id;
  const switchForm = (page, to) => page.evaluate(([sel, f]) => document.querySelector(sel).setAttribute("data-form", f), [root(id), to]);

  test(`${id}: never the moving form by default; the default form rests`, { skip: noBrowser }, async () => {
    assert.notEqual(still(), form);
    const { context, page } = await open(await pageFor(id, still()));
    try {
      await frames(page);
      assert.equal(await page.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).length, root(id)), 0);
    } finally {
      await context.close();
    }
  });

  test(`${id} ${form}: every move ends within 1000 ms, delays included, on every motion value, and moves once`, { skip: noBrowser, timeout: 60000 }, async () => {
    assert.ok(MOTIONS.length >= 5, `motion values: ${MOTIONS.join(", ")}`);
    for (const motion of MOTIONS) {
      const { context, page } = await open(await pageFor(id, still(), { motion }));
      try {
        await watchMotion(page, root(id), { subtree: true });
        await switchForm(page, form);
        if (motion === "still") {
          assert.deepEqual(await motionSeen(page, { none: true }), [], "the still value moves nothing");
          continue;
        }
        assert.ok((await motionSeen(page)).length > 0, `${motion}: something moved`);
        const timings = await page.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).map((a) => ({ ...a.effect.getComputedTiming(), iterations: a.effect.getTiming().iterations })), root(id));
        assert.ok(timings.length > 0, motion);
        for (const t of timings) {
          assert.equal(t.iterations, 1, `${motion}: plays once`);
          assert.ok(Number.isFinite(t.endTime) && t.endTime > 0 && t.delay + t.activeDuration + t.endDelay <= 1000, `${motion}: ends at ${t.delay} + ${t.activeDuration} ms`);
        }
        await page.waitForFunction((sel) => document.querySelector(sel).getAnimations({ subtree: true }).every((a) => a.playState === "finished"), root(id), { timeout: 3000 });
      } finally {
        await context.close();
      }
    }
  });

  test(`${id} ${form}: a surface below the fold has not moved before it is scrolled in, and is never hidden while it waits`, { skip: noBrowser, timeout: 30000 }, async () => {
    const { context, page } = await open(await pageFor(id, form, { before: SPACER }));
    try {
      await page.waitForTimeout(2500);
      const waiting = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        const anims = el.getAnimations({ subtree: true });
        const parts = [...el.querySelectorAll('[data-part="layer"] > *')];
        return { finished: anims.filter((a) => a.playState === "finished" || (a.currentTime ?? 0) > 0).length, drawn: parts.length > 0 && parts.every((p) => Number(getComputedStyle(p).opacity) > 0) };
      }, root(id));
      assert.deepEqual(waiting, { finished: 0, drawn: true }, "below the fold, nothing has played");
      await page.locator(root(id)).scrollIntoViewIfNeeded();
      await page.waitForFunction((sel) => {
        const anims = document.querySelector(sel).getAnimations({ subtree: true });
        return anims.length > 0 && anims.every((a) => a.playState === "finished");
      }, root(id), { timeout: 5000 });
    } finally {
      await context.close();
    }
  });

  test(`${id} ${form}: reduced motion turned on during the move stops it at once`, { skip: noBrowser, timeout: 30000 }, async () => {
    const { context, page } = await open(await pageFor(id, form, { preset: "Kinetic" }));
    try {
      await started(page, id);
      const before = await page.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).filter((a) => a.playState === "running").length, root(id));
      assert.ok(before > 0, "the move was running");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await frames(page);
      assert.equal(await page.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).length, root(id)), 0);
    } finally {
      await context.close();
    }
  });

  test(`${id} ${form}: a surface six views tall starts once its top is halfway up the view`, { skip: noBrowser, timeout: 30000 }, async () => {
    // A tall surface can never show a fifth of itself at once: the start is read on the part of the view it covers.
    const tall = `<style>${root(id)} { min-block-size: 4800px; }</style>${SPACER}`;
    const { context, page } = await open(await pageFor(id, form, { before: tall }));
    try {
      assert.equal(await page.getAttribute(root(id), "data-state"), "waiting");
      await page.evaluate((sel) => scrollTo(0, document.querySelector(sel).getBoundingClientRect().top + scrollY - innerHeight / 2), root(id));
      await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "shown", root(id), { timeout: 5000 });
    } finally {
      await context.close();
    }
  });

  test(`${id} ${form}: the still axis set during the move stops it at once`, { skip: noBrowser, timeout: 30000 }, async () => {
    const { context, page } = await open(await pageFor(id, form, { preset: "Kinetic" }));
    try {
      await started(page, id);
      await page.evaluate(() => document.documentElement.setAttribute("data-lz-motion", "still"));
      await frames(page);
      assert.equal(await page.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).length, root(id)), 0);
    } finally {
      await context.close();
    }
  });

  for (const [label, opts] of [["reduced motion", { reduced: true }], ["the still axis", { still: true }]]) {
    test(`${id} ${form}: under ${label} nothing moves and the layer still shows`, { skip: noBrowser, timeout: 30000 }, async () => {
      // The same switch with motion on moves (so the check below is not vacuous).
      const control = await open(await pageFor(id, still()));
      try {
        await watchMotion(control.page, root(id), { subtree: true });
        await switchForm(control.page, form);
        assert.ok((await motionSeen(control.page)).length > 0, "with motion on, the switch moves");
      } finally {
        await control.context.close();
      }
      const { context, page } = await open(await pageFor(id, still(), { still: !!opts.still }), { reduced: !!opts.reduced });
      try {
        await watchMotion(page, root(id), { subtree: true });
        await switchForm(page, form);
        assert.deepEqual(await motionSeen(page, { none: true }), []);
        assert.equal(await page.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).length, root(id)), 0);
        const shown = await page.evaluate((sel) => {
          const parts = [...document.querySelector(sel).querySelectorAll('[data-part="layer"] > *')];
          return parts.length > 0 && parts.every((p) => Number(getComputedStyle(p).opacity) > 0 && p.getBoundingClientRect().width > 0);
        }, root(id));
        assert.equal(shown, true, "the layer's parts are drawn at rest");
      } finally {
        await context.close();
      }
    });
  }
}

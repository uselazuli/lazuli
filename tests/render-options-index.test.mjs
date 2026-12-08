// The options page render-options writes (index.html), through a browser: the run writes it, the dark thumbnails come
// from the same option file, both schemes pass text contrast and show focus, and --embed names no local path.
// The checks that need no browser are in options-sheet.test.mjs.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "yaml";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { renderOptions } from "../src/commands/render-options.mjs";
import { compareOptions } from "../src/commands/compare-designs.mjs";

const fixtures = fileURLToPath(new URL("./fixtures/options/", import.meta.url));
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/layout.yaml", import.meta.url), "utf8"));

const made = [];
after(async () => {
  for (const dir of made) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

// A folder whose own name carries spaces, accents, '#' and '%'.
async function trickyFolder() {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli index "));
  made.push(parent);
  const folder = path.join(parent, "opções #1 50% café");
  await fs.mkdir(folder, { recursive: true });
  return folder;
}

const attrs = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, "g"))].map((m) => m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"'));
const cardsOf = (html) => html.split('<article class="lzo-option"').slice(1);

const lum = ([r, g, b]) => {
  const c = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

// Every element with its own text: its color, the first opaque background up its ancestors, and whether it is large.
const readText = () => {
  const rgb = (s) => s.match(/[\d.]+/g).map(Number);
  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    let bg = null;
    for (let p = el; p && !bg; p = p.parentElement) {
      const c = rgb(getComputedStyle(p).backgroundColor);
      if (c.length < 4 || c[3] === 1) bg = c.slice(0, 3);
    }
    const size = parseFloat(cs.fontSize);
    out.push({ text: el.textContent.trim().slice(0, 40), color: rgb(cs.color).slice(0, 3), bg: bg ?? [255, 255, 255], large: size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700) });
  }
  return out;
};

// A dark scheme for one option, inside the option file itself.
// A moving part and no dark style: its dark thumbnail is the same as its light one.
const SPIN_STYLE = "<style>@keyframes lzo-spin { to { transform: rotate(360deg); } } body::after { content: ''; display: block; width: 60px; height: 60px; background: #777; animation: lzo-spin 0.7s linear infinite; }</style>";
const DARK_STYLE = "<style>@media (prefers-color-scheme: dark) { html, body { background: #101418 !important; color: #f0f0f0 !important; } }</style>";

test("render-options writes index.html beside the PNG sheets, and the page passes text contrast and shows focus in light and dark", { skip: noBrowser }, async () => {
  const folder = await trickyFolder();
  await fs.cp(path.join(fixtures, "six"), folder, { recursive: true });
  const darkFile = path.join(folder, "option-2-flat.html");
  await fs.writeFile(darkFile, (await fs.readFile(darkFile, "utf8")).replace("</head>", `${DARK_STYLE}</head>`));
  const spinFile = path.join(folder, "option-3-side.html");
  await fs.writeFile(spinFile, (await fs.readFile(spinFile, "utf8")).replace("</head>", `${SPIN_STYLE}</head>`));
  const r = await renderOptions({ folder, widths: [1440, 390], browser: await sharedBrowser(), rules: stubs });
  assert.equal(r.index, path.join(folder, "index.html"));
  for (const w of ["1440", "390"]) assert.ok(existsSync(r.sheets[w]), r.sheets[w]);
  // The dark reading comes from the same option file with the dark scheme emulated.
  const at = (file) => r.options.find((o) => o.file === file);
  assert.deepEqual(at("option-2-flat.html").dark, { 1440: "differs", 390: "differs" });
  assert.deepEqual(at("option-1-bleed.html").dark, { 1440: "same", 390: "same" });
  assert.deepEqual(at("option-3-side.html").dark, { 1440: "same", 390: "same" });
  assert.ok(existsSync(path.join(folder, "thumbs", "option-2-flat-1440-dark.png")));
  assert.ok(!existsSync(path.join(folder, "thumbs", "option-1-bleed-1440-dark.png")));
  assert.ok(!existsSync(path.join(folder, "dark")));
  const html = await fs.readFile(r.index, "utf8");
  const cards = cardsOf(html);
  assert.equal(cards.length, 6);
  assert.equal(attrs(cards[1], "src").filter((s) => s.endsWith("-dark.png")).length, 2, cards[1]);
  assert.ok(cards[0].includes("same in dark") && attrs(cards[0], "src").length === 2, cards[0]);
  const base = pathToFileURL(r.index);
  for (const ref of [...attrs(html, "href"), ...attrs(html, "src")].filter((x) => !x.startsWith("#"))) {
    assert.ok(existsSync(fileURLToPath(new URL(ref, base))), ref);
  }
  // The page written in the folder is not an option on the next run, nor for compare-designs --options.
  const again = await renderOptions({ folder, widths: [1440], browser: await sharedBrowser(), rules: stubs });
  assert.equal(again.options.length, 6);
  assert.deepEqual(again.kept, [390]);
  assert.deepEqual(again.options.find((o) => o.file === "option-2-flat.html").dark, { 1440: "differs", 390: "differs" });
  const cmp = await compareOptions({ folder, baseline: path.join(folder, "option-1-bleed.html"), widths: [1440], cwd: folder, out: path.join(folder, "compare.json"), browser: await sharedBrowser() });
  assert.ok(!cmp.order.includes("index.html"), cmp.order.join(", "));
  const browser = await sharedBrowser();
  for (const scheme of ["light", "dark"]) {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
      try {
        const page = await context.newPage();
        await page.goto(base.href);
        const naturalOk = await page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
        assert.ok(naturalOk, `${scheme}: an image did not load`);
        for (const t of await page.evaluate(readText)) {
          const need = t.large ? 3 : 4.5;
          assert.ok(ratio(t.color, t.bg) >= need, `${scheme} ${width}: "${t.text}" ${ratio(t.color, t.bg).toFixed(2)} < ${need}`);
        }
        await page.keyboard.press("Tab");
        const focus = await page.evaluate(() => {
          const el = document.activeElement;
          const cs = getComputedStyle(el);
          const rgb = (s) => s.match(/[\d.]+/g).map(Number).slice(0, 3);
          let bg = null;
          for (let p = el; p && !bg; p = p.parentElement) {
            const c = getComputedStyle(p).backgroundColor.match(/[\d.]+/g).map(Number);
            if (c.length < 4 || c[3] === 1) bg = c.slice(0, 3);
          }
          return { tag: el.tagName, style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), color: rgb(cs.outlineColor), bg };
        });
        assert.equal(focus.tag, "A");
        assert.ok(focus.style !== "none" && focus.width >= 2, JSON.stringify(focus));
        assert.ok(ratio(focus.color, focus.bg) >= 3, `${scheme}: focus ring ${ratio(focus.color, focus.bg).toFixed(2)}`);
      } finally {
        await context.close();
      }
    }
  }
});

test("--embed through render-options names no local path, also when a reference's measured: path is absolute and missing", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli embed "));
  made.push(cwd);
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli elsewhere "));
  made.push(outside);
  const folder = path.join(cwd, "options");
  await fs.cp(path.join(fixtures, "six"), folder, { recursive: true });
  const lean = async (file, name) => {
    const f = path.join(folder, file);
    await fs.writeFile(f, (await fs.readFile(f, "utf8")).replace("</head>", `<!-- Leans on: ${name} --></head>`));
  };
  await lean("option-1-bleed.html", "Inside");
  await lean("option-2-flat.html", "Outside");
  const inside = path.join(cwd, ".lazuli", "references", "gone.json");
  const away = path.join(outside, "far away.json");
  const entry = (name, measured) => `- Reference: ${name}\n  - Source: https://example.com\n  - Kind: site\n  - Measured: ${measured}\n`;
  await fs.writeFile(path.join(cwd, "LAZULI.md"), `# LAZULI.md\n\n## References\n\n${entry("Inside", inside)}${entry("Outside", away)}`);
  const r = await renderOptions({ folder: "options", cwd, widths: [1440], embed: true, browser: await sharedBrowser(), rules: stubs });
  const html = await fs.readFile(r.index, "utf8");
  assert.ok(html.includes("the measurements of Inside in .lazuli/references/gone.json could not be read"), html);
  assert.ok(html.includes("the measurements of Outside in far away.json could not be read"), html);
  for (const src of attrs(html, "src")) assert.ok(src.startsWith("data:image/png;base64,"), src.slice(0, 40));
  assert.ok(!/[A-Za-z]:[\\/]/.test(html), "a drive letter");
  assert.ok(!/(^|[\s"'(>])\/(Users|home|tmp|var|private)\//im.test(html) && !/\\Users\\/i.test(html), "a home folder");
  assert.ok(!/file:\/\//i.test(html), "a file URL");
  for (const p of [cwd, outside, os.tmpdir(), os.homedir()]) assert.ok(!html.includes(p) && !html.includes(p.replace(/\\/g, "/")), `the path ${p}`);
});

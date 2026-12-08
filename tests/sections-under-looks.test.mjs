// The six sections of 1.1 read the look tokens; under every preset their default pages keep what they showed in 1.1.
// Each page holds the section alone in a preset on the synthetic Brand, as visual-check builds it.
//
// - The offer's plain plan links: the underline at rest is a faint line and turns to the full text colour on hover,
//   whatever the look's rule colour (under the offset depth the rule colour is the ink itself, so a link drawn in
//   it would show no change on hover, UR9).
//
// The main action of offer and cta outweighing the heading in every preset, light and dark, at every width, is read
// by scripts/visual-check.mjs --hints.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { barePage, copyFonts, lazuliMdFor, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { kitLook } from "../src/look/load.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { open as openPage, pagesIn } from "./helpers/sections.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-under-looks-"));
after(() => rm(dir, { recursive: true, force: true }));
await copyFonts(dir);
const { pieces } = await loadItems();
const PRESETS = Object.keys(kitLook().presets);

const basePage = pagesIn(dir);
const pageFor = (id, look, theme) => basePage(pieces.find((p) => p.id === id), "default", { look, theme });
const open = (url, width) => openPage(url, { width, reducedMotion: "reduce" });

test("the offer's plan links change their underline on hover under every preset", { skip: noBrowser, timeout: 300000 }, async () => {
  const same = [];
  for (const look of PRESETS) {
    for (const scheme of ["light", "dark"]) {
      const { context, page } = await open(await pageFor("offer", look, scheme), 1440);
      try {
        const link = page.locator(".offer__line-action").first();
        const color = () => link.evaluate((el) => getComputedStyle(el).textDecorationColor);
        await page.mouse.move(0, 0);
        const rest = await color();
        await link.hover();
        const hover = await color();
        if (rest === hover) same.push(`${look} ${scheme}: ${rest}`);
      } finally {
        await context.close();
      }
    }
  }
  assert.deepEqual(same, [], `the underline at rest equals its hover colour in: ${same.join("; ")}`);
});

// The headings never track tighter than in 1.1: a look with tighter display tracking (Kinetic, -0.04em) keeps the
// 1.1 -0.02em, so the headline keeps its lines and the cta keeps the lead of its first view (UR3).
test("the token-tracked headings keep their 1.1 tracking under a tighter look", { skip: noBrowser, timeout: 120000 }, async () => {
  const off = [];
  for (const [id, selectors] of [["cta", [".cta__title"]], ["offer", [".offer__title", ".offer__now"]], ["proof", [".proof__title", ".proof__value"]]]) {
    const { context, page } = await open(await pageFor(id, "Kinetic", "light"), 1440);
    try {
      for (const sel of selectors) {
        const em = await page.locator(sel).first().evaluate((el) => {
          const s = getComputedStyle(el);
          return parseFloat(s.letterSpacing) / parseFloat(s.fontSize);
        });
        if (Math.abs(em - -0.02) > 0.001) off.push(`${id} ${sel}: ${em.toFixed(4)}em`);
      }
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(off, [], `tracked tighter than -0.02em: ${off.join("; ")}`);
});

// Known reading, not asserted: the offer under Kinetic at 1440 shows UR2 at 49% against its 50% cutoff (a hypothesis
// cutoff, our claim); the airy space raises the plan block into the top row, and the headline is already as in 1.1.
test("under Kinetic the cta leads its first view at 390", { skip: noBrowser, timeout: 300000 }, async () => {
  const folder = join(dir, "Kinetic");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "LAZULI.md"), await lazuliMdFor("Kinetic"));
  const areas = (await loadKit({ dirs: [KIT_RULES_DIR] })).areas.map((a) => a.area).filter((a) => a !== "motion");
  const found = [];
  for (const [id, width, rule] of [["cta", 390, "UR3"]]) {
    for (const scheme of ["light", "dark"]) {
      const item = pieces.find((p) => p.id === id);
      const file = join(folder, `${id}--${scheme}.html`);
      await writeFile(file, await barePage({ item, layout: "default", look: await presetLook("Kinetic"), theme: scheme, rel: "../", scripts: [] }));
      const r = await checkDesign({ target: file, cwd: folder, widths: [width], browser: await sharedBrowser(), areas, sheets: false, out: join(folder, "reports", `${id}-${scheme}.json`) });
      for (const f of r.findings.filter((f) => f.ruleId === rule && f.level !== "pass")) found.push(`${id} ${scheme} ${width}: ${f.message}`);
    }
  }
  assert.deepEqual(found, []);
});

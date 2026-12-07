// The six sections of 1.1 under Classic: each default page renders as it did in 1.1, at 1440 and 390, light and
// dark, and a project made with 1.1 keeps its hash lock when it runs add again.
//
// The 1.1 pages are kept twice in tests/fixtures/classic-pin: as PNG renders (made on the platform and browser
// named in baseline.json, and compared only there, since text rasterizes differently elsewhere) and as the pages
// themselves under pages/, rendered beside today's page on every platform. The break variant pages are kept as
// pages only.
import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { add } from "../src/commands/add.mjs";
import { kitLook } from "../src/look/load.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { PIN_TOLERANCE, pinCases, pixelDiff, shoot, variantPinCases } from "./helpers/classic-pin.mjs";

const PIN = fileURLToPath(new URL("./fixtures/classic-pin/", import.meta.url));
const PAGES = fileURLToPath(new URL("./fixtures/components/", import.meta.url));
const baseline = JSON.parse(await fs.readFile(path.join(PIN, "baseline.json"), "utf8"));

// The live comparison (same browser, same run) allows no differing pixel; a PNG made earlier allows PIN_TOLERANCE.
function within(d, what, tolerance) {
  assert.notEqual(d.differ, null, `${what}: the renders differ in size (${d.a.join("x")} and ${d.b.join("x")})`);
  assert.ok(d.differ / d.pixels <= tolerance, `${what}: ${d.differ} of ${d.pixels} pixels differ (${((100 * d.differ) / d.pixels).toFixed(3)}%)`);
}

// Today's page and the kept 1.1 page, rendered by the same browser: not one pixel apart.
async function sameAs11(browser, page, width) {
  const now = await shoot(browser, pathToFileURL(path.join(PAGES, page)).href, width);
  const then = await shoot(browser, pathToFileURL(path.join(PIN, "pages", page)).href, width);
  within(await pixelDiff(browser, now, then), `${page} at ${width} against the 1.1 page`, 0);
  return now;
}

for (const c of variantPinCases()) {
  test(`${c.page} at ${c.width} renders as in 1.1 under Classic`, { skip: noBrowser, timeout: 120000 }, async () => {
    await sameAs11(await sharedBrowser(), c.page, c.width);
  });
}

for (const c of pinCases()) {
  test(`${c.page} at ${c.width} renders as in 1.1 under Classic`, { skip: noBrowser, timeout: 120000 }, async (t) => {
    const browser = await sharedBrowser();
    const now = await sameAs11(browser, c.page, c.width);
    const major = (v) => String(v).split(".")[0];
    if (process.platform === baseline.platform && major(browser.version()) === major(baseline.browser)) {
      within(await pixelDiff(browser, now, await fs.readFile(path.join(PIN, c.png))), `${c.page} at ${c.width} against ${c.png}`, PIN_TOLERANCE);
    } else {
      t.diagnostic(`${c.png} was rendered on ${baseline.platform} with browser ${baseline.browser}; this run (${process.platform}, ${browser.version()}) compares with the 1.1 page only`);
    }
  });
}

// A 1.1 project: a page holding the 1.1 call to action, ## Brand with dark lines, no ## Look, and the cta.css that
// add wrote in 1.1.1 with its hash note.
const MD = `# LAZULI.md

## Brand

- Color: ink #15191d
- Color: paper #e8ebee
- Color: action #c2381b
- Color: ink dark #e4e7ea
- Color: paper dark #121518
- Color: action dark #f06a48
- Font: Lora, serif (display)
- Font: Geist, sans-serif (text)

## Mode

delegate

## Goals

- Piece: Call to action
  - Target: ./index.html
  - Understand: what to do next
  - Feel: sure of the next step
  - Do: ask for a repair price
`;

async function with11Project(fn) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli 1.1 project "));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), MD);
    await fs.writeFile(path.join(cwd, "index.html"), '<!doctype html><main><section data-piece="cta" class="cta"></section></main>\n');
    const css = (await fs.readFile(path.join(PIN, "cta-1.1.css"), "utf8")).replace(/\r\n/g, "\n");
    const body = `${css.trimEnd()}\n`;
    const hash = createHash("sha256").update(body).digest("hex").slice(0, 16);
    await fs.mkdir(path.join(cwd, "lazuli"));
    await fs.writeFile(path.join(cwd, "lazuli", "cta.css"), `/* Lazuli cta 1.1.1 sha256-${hash} */\n${body}`);
    await fn(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("a 1.1 project that runs add cta again gets Classic, and its hand-edited cta.css is still refused", async () => {
  await with11Project(async (cwd) => {
    const file = path.join(cwd, "lazuli", "cta.css");
    await fs.appendFile(file, ".cta__title { letter-spacing: 0; }\n");
    const edited = await fs.readFile(file, "utf8");
    await assert.rejects(add({ piece: "cta", cwd }), (err) => {
      assert.equal(err.code, "ADD_INPUT");
      assert.deepEqual(err.problems, [
        `${path.join("lazuli", "cta.css")} was edited by hand (its content no longer matches the note on its first line); nothing was written. Use --force to replace it.`,
      ]);
      return true;
    });
    assert.equal(await fs.readFile(file, "utf8"), edited);
    assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), MD);
    await assert.rejects(fs.access(path.join(cwd, "lazuli", "tokens.css")));
  });
});

test("a 1.1 project whose cta.css is as 1.1 wrote it gets Classic and today's cta.css on the Classic tokens", async () => {
  await with11Project(async (cwd) => {
    const r = await add({ piece: "cta", cwd });
    assert.deepEqual(r.look, { axes: kitLook().presets.Classic, source: "classic" });
    assert.ok(r.notes.includes("No ## Look in LAZULI.md and this project holds Lazuli 1.1 pieces, so the Classic look was written; lazuli suggest-look offers new looks."), r.notes.join("\n"));
    const css = await fs.readFile(path.join(cwd, "lazuli", "cta.css"), "utf8");
    assert.match(css.split("\n", 1)[0], /^\/\* Lazuli cta \S+ sha256-[0-9a-f]{16} \*\/$/);
    assert.ok(css.includes("border-radius: var(--lz-radius-s);"), css);
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    for (const line of ["--lz-radius-s: 0.25rem;", "--lz-border-w: 0.125rem;", "--lz-space: 1rem;", "--lz-elev-1: none;"]) assert.ok(tokens.includes(line), line);
  });
});

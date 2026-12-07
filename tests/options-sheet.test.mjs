// The options page render-options writes (index.html), read without a browser.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { renderOptions } from "../src/commands/render-options.mjs";
import { compareOptions } from "../src/commands/compare-designs.mjs";
import { relativeHref, writeOptionsIndex } from "../src/report/options-sheet.mjs";

const THEME = fileURLToPath(new URL("../src/report/sheet-theme.css", import.meta.url));
// A 1 by 1 PNG, enough for a thumbnail file that exists.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const made = [];
after(async () => {
  for (const dir of made) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

// A folder whose own name and file names carry spaces, accents, '#' and '%'.
async function trickyFolder() {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli index "));
  made.push(parent);
  const folder = path.join(parent, "opções #1 50% café");
  await fs.mkdir(path.join(folder, "thumbs"), { recursive: true });
  return folder;
}

const FILES = ["a plain.html", "b opção #2.html", "c 50% off.html", "d café.html", "e #hash%25.html", "f done.html"];
const stem = (file) => path.basename(file, ".html");
const reportFile = (folder, file) => path.join(folder, "reports", `${stem(file)}.json`);
const REPORT_FINDINGS = [
  { ruleId: "CR1", level: "fail", width: 1440 },
  { ruleId: "TR5", level: "fail", width: 390 },
  { ruleId: "UR2", level: "hint", width: 1440 },
  { ruleId: "UR3", level: "hint", width: 1440 },
  { ruleId: "LR1", level: "pass", width: 1440 },
];

// The files a run leaves: option pages, light thumbnails, dark thumbnails for the option that changes in dark, and a
// check-design report for the third option. Options 2 and 3: dark differs; option 4: same in dark; the rest: no dark reading.
async function fakeRun(folder) {
  for (const file of FILES) {
    await fs.writeFile(path.join(folder, file), "<!doctype html><title>x</title>");
    for (const w of [1440, 390]) await fs.writeFile(path.join(folder, "thumbs", `${stem(file)}-${w}.png`), PNG);
  }
  for (const file of [FILES[1], FILES[2]]) for (const w of [1440, 390]) await fs.writeFile(path.join(folder, "thumbs", `${stem(file)}-${w}-dark.png`), PNG);
  await fs.mkdir(path.join(folder, "reports"));
  await fs.writeFile(reportFile(folder, FILES[2]), JSON.stringify({ target: path.join(folder, FILES[2]), findings: REPORT_FINDINGS }));
  const dark = { 1: { 1440: "differs", 390: "differs" }, 2: { 1440: "differs", 390: "same" }, 3: { 1440: "same", 390: "same" } };
  return {
    folder,
    widths: [1440, 390],
    height: 900,
    warn: () => {},
    options: FILES.map((file, i) => ({
      file,
      ...(dark[i] ? { dark: dark[i] } : {}),
      lines: { 1440: [`scale 2x text at 1440 for ${file}`, "no hints"], 390: [`scale 1.5x text at 390 for ${file}`, "hints UR2"] },
    })),
  };
}

const attrs = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, "g"))].map((m) => m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"'));
const cardsOf = (html) => html.split('<article class="lzo-option"').slice(1);

test("relativeHref is relative to the index folder and encoded segment by segment, for Windows and POSIX paths", () => {
  assert.equal(relativeHref("D:\\work\\opções #1 50%", "D:\\work\\opções #1 50%\\thumbs\\b opção #2-1440.png", path.win32), "thumbs/b%20op%C3%A7%C3%A3o%20%232-1440.png");
  assert.equal(relativeHref("D:\\work\\opts", "D:\\work\\opts\\c 50% off.html", path.win32), "c%2050%25%20off.html");
  assert.equal(relativeHref("/srv/work/opções #1", "/srv/work/opções #1/thumbs/e #hash%25-390-dark.png", path.posix), "thumbs/e%20%23hash%2525-390-dark.png");
  assert.equal(relativeHref("/srv/work/opts", "/srv/work/opts/reports/a plain.json", path.posix), "reports/a%20plain.json");
});

test("the index has one card per option with both thumbnails, the file name, the measures and a check-design summary", async () => {
  const folder = await trickyFolder();
  const index = await writeOptionsIndex(await fakeRun(folder));
  assert.equal(index, path.join(folder, "index.html"));
  const html = await fs.readFile(index, "utf8");
  const cards = cardsOf(html);
  assert.equal(cards.length, FILES.length);
  FILES.forEach((file, i) => {
    const card = cards[i];
    const shown = file.replace(/&/g, "&amp;");
    assert.ok(card.includes(`>${shown}</a>`), `${file}: file name`);
    assert.ok(attrs(card, "src").length >= 2, `${file}: thumbnails`);
    assert.ok(card.includes(`alt="${shown} at 1440 px"`) && card.includes(`alt="${shown} at 390 px"`), `${file}: alt text`);
    assert.ok(card.includes(`scale 2x text at 1440 for ${shown}`) && card.includes(`scale 1.5x text at 390 for ${shown}`), `${file}: measures`);
  });
  assert.ok(/check-design, \d{4}-\d{2}-\d{2}: fails CR1, TR5; 2 hints/.test(cards[2]), cards[2]);
  assert.ok(cards[2].includes(">check-design report</a>"), "report link");
  assert.ok(!cards[0].includes("check-design"), "no summary without a report");
  assert.ok(html.includes("6 options in file order, not ranked."), html.slice(0, 2000));
  assert.ok(!/rank(ed)? (first|best)|score|winner/i.test(html.replace("not ranked", "")), "no ranking");
  assert.ok(!html.includes("\u2014"));
  assert.ok(html.includes('<meta name="generator" content="Lazuli render-options">'), "the page says who wrote it");
});

test("dark: an option that changes in dark shows a second pair from its dark thumbnails; one that does not says same in dark", async () => {
  const folder = await trickyFolder();
  const html = await fs.readFile(await writeOptionsIndex(await fakeRun(folder)), "utf8");
  const cards = cardsOf(html);
  // Option 2: both widths differ, so four pictures, two of them the dark thumbnails.
  const srcs1 = attrs(cards[1], "src");
  assert.equal(srcs1.length, 4, srcs1.join(" "));
  assert.equal(srcs1.filter((s) => s.endsWith("-dark.png")).length, 2);
  assert.ok(cards[1].includes(`alt="b opção #2.html at 1440 px, dark"`), cards[1]);
  assert.ok(!cards[1].includes("same in dark"));
  // Option 3: 1440 differs, 390 is the same; the dark 390 view is the light thumbnail.
  const srcs2 = attrs(cards[2], "src");
  assert.equal(srcs2.length, 4, srcs2.join(" "));
  assert.equal(srcs2.filter((s) => s.endsWith("-dark.png")).length, 1);
  // Option 4: same in dark, one pair.
  assert.equal(attrs(cards[3], "src").length, 2);
  assert.ok(cards[3].includes("same in dark"), cards[3]);
  // Options without a dark reading say nothing about dark.
  assert.equal(attrs(cards[0], "src").length, 2);
  assert.ok(!/dark/i.test(cards[0].replace(/href="[^"]*"/g, "")), cards[0]);
  // No separate dark page is linked.
  assert.ok(!html.includes("Dark version") && !attrs(html, "href").some((h) => h.startsWith("dark/")));
});

test("every href and src of the written index resolves to a file from the index's own folder, also after the folder moves", async () => {
  const folder = await trickyFolder();
  await writeOptionsIndex(await fakeRun(folder));
  const moved = path.join(path.dirname(folder), "moved #2 ação %");
  await fs.rename(folder, moved);
  const html = await fs.readFile(path.join(moved, "index.html"), "utf8");
  const refs = [...attrs(html, "href"), ...attrs(html, "src")].filter((r) => !r.startsWith("#"));
  assert.ok(refs.length >= FILES.length * 3 + 1, String(refs.length));
  const base = pathToFileURL(path.join(moved, "index.html"));
  for (const ref of refs) {
    assert.ok(!/^[a-z]+:/i.test(ref) && !ref.startsWith("/"), `${ref} is not relative`);
    const file = fileURLToPath(new URL(ref, base));
    assert.ok(existsSync(file), `${ref} does not resolve: ${file}`);
    assert.ok(file.startsWith(moved + path.sep), `${ref} leaves the folder`);
  }
});

test("--embed puts the thumbnails in as data URIs, keeps the page links relative and holds no local absolute path", async () => {
  const folder = await trickyFolder();
  await writeOptionsIndex({ ...(await fakeRun(folder)), embed: true });
  const html = await fs.readFile(path.join(folder, "index.html"), "utf8");
  const srcs = attrs(html, "src");
  assert.equal(srcs.length, FILES.length * 2 + 4);
  for (const src of srcs) assert.ok(src.startsWith("data:image/png;base64,"), src.slice(0, 40));
  const base = pathToFileURL(path.join(folder, "index.html"));
  for (const href of attrs(html, "href").filter((r) => !r.startsWith("#"))) {
    assert.ok(!/^[a-z]+:/i.test(href), href);
    assert.ok(existsSync(fileURLToPath(new URL(href, base))), href);
  }
  assert.ok(!/[A-Za-z]:[\\/]/.test(html), "a drive letter");
  assert.ok(!/\/Users\/|\/home\/|\\Users\\/i.test(html), "a home folder");
  assert.ok(!/file:\/\//i.test(html), "a file URL");
  assert.ok(!html.includes(os.tmpdir()) && !html.includes(folder), "the folder path");
});

test("a report is shown only when its target is the option file; another target is left out with a line on stderr", async () => {
  const folder = await trickyFolder();
  const run = await fakeRun(folder);
  // Option 1's report names option 6 as its target; option 6's report names a relative path to itself; option 4's cannot be read.
  await fs.writeFile(reportFile(folder, FILES[0]), JSON.stringify({ target: path.join(folder, FILES[5]), findings: REPORT_FINDINGS }));
  await fs.writeFile(reportFile(folder, FILES[5]), JSON.stringify({ target: path.relative(path.dirname(folder), path.join(folder, FILES[5])), findings: [] }));
  // 01:00 UTC: the day before in a zone west of UTC, so the local date is the one shown.
  const old = new Date("2026-11-30T01:00:00Z");
  const day = `${old.getFullYear()}-${String(old.getMonth() + 1).padStart(2, "0")}-${String(old.getDate()).padStart(2, "0")}`;
  await fs.utimes(reportFile(folder, FILES[5]), old, old);
  await fs.writeFile(reportFile(folder, FILES[3]), "not json");
  const warned = [];
  const html = await fs.readFile(await writeOptionsIndex({ ...run, cwd: path.dirname(folder), warn: (line) => warned.push(line) }), "utf8");
  const cards = cardsOf(html);
  assert.ok(!cards[0].includes("check-design"), cards[0]);
  // The option file was written after its report: the summary says the report is older.
  assert.ok(cards[5].includes(`check-design, ${day}, older than the option: no fails, no hints`), cards[5]);
  assert.ok(!cards[2].includes("older than the option"), cards[2]);
  assert.ok(cards[3].includes("check-design report could not be read"), cards[3]);
  assert.equal(warned.length, 1, warned.join("\n"));
  assert.ok(warned[0].includes(`reports/${stem(FILES[0])}.json`) && warned[0].includes("not on the option a plain.html"), warned[0]);
});

test("the sheet theme is read from the one kit file, with the Lazuli tokens and both color schemes", async () => {
  const theme = await fs.readFile(THEME, "utf8");
  const folder = await trickyFolder();
  const html = await fs.readFile(await writeOptionsIndex(await fakeRun(folder)), "utf8");
  assert.ok(html.includes(theme.trim()), "the theme file is the page style");
  for (const token of ["#23399A", "#8A6516", '"Schibsted Grotesk"', '"JetBrains Mono"', "system-ui", "ui-monospace", "prefers-color-scheme: dark", ":focus-visible"]) {
    assert.ok(theme.includes(token), token);
  }
  assert.ok(!/#F6F1E7/i.test(theme), "the warm off-white");
  assert.ok(!/url\(/.test(theme) && !/@font-face/.test(theme), "no font files");
  for (const file of ["../src/report/options-sheet.mjs"]) {
    const src = await fs.readFile(new URL(file, import.meta.url), "utf8");
    assert.ok(!/#[0-9a-f]{3,8}\b(?![-\w])/i.test(src.replace(/href="#[^"]*"/g, "")), `${file} holds a color`);
    assert.ok(!/font-family|rgb\(/.test(src), `${file} holds a style token`);
  }
});

test("an option file named index.html is refused with a clear message; the page render-options wrote is not an option", async () => {
  const folder = await trickyFolder();
  for (let i = 1; i <= 6; i++) await fs.writeFile(path.join(folder, `option-${i}.html`), "<!doctype html><title>x</title>");
  await fs.writeFile(path.join(folder, "index.html"), "<!doctype html><title>my option</title>");
  await assert.rejects(renderOptions({ folder, rules: [] }), (err) => {
    assert.equal(err.code, "OPTIONS_INPUT");
    assert.match(err.message, /index\.html/);
    assert.match(err.message, /rename/i);
    return true;
  });
  // The page an earlier run wrote is skipped: five options are counted, not six, and none is refused.
  await fs.writeFile(path.join(folder, "index.html"), '<!doctype html><meta name="generator" content="Lazuli render-options"><title>Options</title>');
  await fs.rm(path.join(folder, "option-6.html"));
  await assert.rejects(renderOptions({ folder, rules: [] }), /Found 5 option files/);
});

test("compare-designs --options refuses an option file named index.html with the same message, and skips the page render-options wrote", async () => {
  const folder = await trickyFolder();
  for (let i = 1; i <= 3; i++) await fs.writeFile(path.join(folder, `option-${i}.html`), "<!doctype html><title>x</title>");
  const baseline = path.join(path.dirname(folder), "baseline.html");
  await fs.writeFile(baseline, "<!doctype html><title>base</title>");
  await fs.writeFile(path.join(folder, "index.html"), "<!doctype html><title>my option</title>");
  await assert.rejects(compareOptions({ folder, baseline, cwd: folder }), (err) => {
    assert.equal(err.code, "COMPARE_INPUT");
    assert.match(err.message, /is an option file named index.html; .*Rename the option/);
    return true;
  });
  // The written page is no option: with no other option file the run stops before any browser opens.
  await fs.writeFile(path.join(folder, "index.html"), '<!doctype html><meta name="generator" content="Lazuli render-options"><title>Options</title>');
  for (let i = 1; i <= 3; i++) await fs.rm(path.join(folder, `option-${i}.html`));
  await assert.rejects(compareOptions({ folder, baseline, cwd: folder }), /No .html option file/);
});

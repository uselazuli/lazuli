#!/usr/bin/env node
// Builds one page per element family into a fixture folder: <family>.html holds every element of the family in its
// default form (the first form), with the copy of copy.yaml in its slots (a list of copies places it once per copy). The page wears the look tokens resolved
// from the folder's LAZULI.md (its Brand lines and ## Look, preset Swiss), set on :root, light only. A page whose
// family holds a scripted element loads the classic motion runtime and then each element script, inline, so it
// works opened from disk. An element a member uses (a field's field-message) comes before it with its CSS and
// script, even from another family. Elements are not yet in `lazuli add`, so the page is composed here from the loaded
// element files.
// Two folders are built: the kit's elements (components/elements) into tests/fixtures/elements, and the synthetic
// sample element into tests/fixtures/elements-sample, which proves the harness.
//   node scripts/build-element-fixtures.mjs [--check] [--elements <dir> --fixtures <dir>]
// --check writes nothing and exits 1 when a committed page differs from what it would write, is missing, or is left
// for a family that has no element.
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { FAMILIES, KIT_COMPONENTS_DIR, loadElements, withDeps } from "../src/components/load.mjs";
import { resolveTokens } from "../src/commands/add.mjs";
import { resolveLook } from "../src/look/resolve.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";

export const ELEMENT_FIXTURE_DIR = fileURLToPath(new URL("../tests/fixtures/elements/", import.meta.url));
export const SAMPLE_FIXTURE_DIR = fileURLToPath(new URL("../tests/fixtures/elements-sample/", import.meta.url));
export const SAMPLE_ELEMENTS_DIR = fileURLToPath(new URL("../tests/fixtures/components-loader/good/elements/", import.meta.url));
const RUNTIME = join(KIT_COMPONENTS_DIR, "runtime", "lazuli-motion.classic.js");

const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const script = (js) => `<script>\n${js.trimEnd().replace(/<\/script/gi, "<\\/script")}\n</script>`;
const title = (family) => (family === "ai" ? "AI" : family[0].toUpperCase() + family.slice(1).replace(/-/g, " "));

function fill(markup, copy, id) {
  return markup.replace(/\{\{([a-z0-9-]+)\}\}/gi, (_, slot) => {
    if (copy?.[slot] === undefined) throw new Error(`${id}: copy.yaml has no text for the slot ${slot}`);
    return escape(copy[slot]);
  });
}

// The bundled faces of the 1.1 fixtures (test-only, SIL OFL 1.1), read by relative URL from the sibling folder.
const FONT_CSS = [
  `@font-face { font-family: "Lora"; src: url("../components/fonts/lora-latin-400-normal.woff2") format("woff2"); font-weight: 400; font-style: normal; font-display: block; }`,
  `@font-face { font-family: "Geist"; src: url("../components/fonts/geist-latin.woff2") format("woff2"); font-weight: 100 900; font-style: normal; font-display: block; }`,
].join(" ");
// Off screen but read by assistive technology and the heading outline.
const PAGE_CSS = [
  "html { background: var(--lz-paper); }",
  "body { margin: 0; font-family: var(--lz-font-text); color: var(--lz-ink); }",
  ".fixture-title { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }",
  ".fixture-family { display: grid; gap: calc(var(--lz-space) * 3); justify-items: start; padding: calc(var(--lz-space) * 4); }",
].join("\n");

// The look tokens of the folder's LAZULI.md, as one :root block.
async function rootTokens(fixtureDir) {
  const md = await readLazuliMd(fixtureDir);
  if (!md?.look?.axes) throw new Error(`${join(fixtureDir, "LAZULI.md")} needs a ## Look`);
  const theme = { light: resolveTokens(md.brand), dark: null };
  const { tokens } = resolveLook(md.look, { brand: md.brand, theme, problems: md.problems });
  return `:root {\n${Object.entries(tokens).map(([k, v]) => `  ${k}: ${v};\n`).join("")}}`;
}

// Every family page of the elements in elementsDir as { file, text }, in the order of the families.
export async function buildFamilyPages({ elementsDir, fixtureDir }) {
  const { elements, problems } = await loadElements({ dir: elementsDir });
  if (problems.length > 0) throw new Error(problems.join("\n"));
  if (elements.length === 0) return [];
  const copy = YAML.parse(await readFile(join(fixtureDir, "copy.yaml"), "utf8")) ?? {};
  const tokens = await rootTokens(fixtureDir);
  const runtime = await readFile(RUNTIME, "utf8");
  const pages = [];
  for (const family of FAMILIES) {
    const members = elements.filter((e) => e.family === family);
    if (members.length === 0) continue;
    const markup = members.flatMap((e) => [copy[e.id]].flat().map((c) => fill((e.forms[0].html ?? e.html).trim(), c, e.id)));
    // The elements a member uses come first, each once, with their CSS and script.
    const all = withDeps(members);
    const scripted = all.filter((e) => e.script);
    const text = [
      "<!doctype html>",
      '<html lang="en">',
      "<head>",
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      `<title>${escape(title(family))}, Swiss</title>`,
      `<style>\n${FONT_CSS}\n${tokens}\n${PAGE_CSS}\n</style>`,
      `<style>\n${all.map((e) => e.css.trimEnd()).join("\n\n")}\n</style>`,
      "</head>",
      "<body>",
      '<main class="fixture-family">',
      `<h1 class="fixture-title">${escape(title(family))}</h1>`,
      ...markup,
      "</main>",
      ...(scripted.length > 0 ? [script(runtime), ...scripted.map((e) => script(e.js))] : []),
      "</body>",
      "</html>",
      "",
    ].join("\n");
    pages.push({ file: `${family}.html`, text });
  }
  return pages;
}

// Writes (or with check, compares) the pages of one folder; returns the files that differ.
async function sync({ elementsDir, fixtureDir, check }) {
  const pages = await buildFamilyPages({ elementsDir, fixtureDir });
  const wanted = new Set(pages.map((p) => p.file));
  const differ = [];
  for (const { file, text } of pages) {
    const path = join(fixtureDir, file);
    if (check) {
      let now = null;
      try {
        now = (await readFile(path, "utf8")).replace(/\r\n/g, "\n");
      } catch (err) {
        if (err?.code !== "ENOENT") throw err;
      }
      if (now !== text) differ.push(file);
    } else {
      await writeFile(path, text);
    }
  }
  // A page of a family that no longer has an element is stale.
  for (const file of (await readdir(fixtureDir)).filter((f) => f.endsWith(".html") && !wanted.has(f))) {
    if (check) differ.push(file);
    else await rm(join(fixtureDir, file));
  }
  return { count: pages.length, differ };
}

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const value = (flag) => (args.includes(flag) ? resolve(args[args.indexOf(flag) + 1]) : undefined);
  const elementsDir = value("--elements");
  const fixtureDir = value("--fixtures");
  if ((elementsDir === undefined) !== (fixtureDir === undefined)) {
    console.error("--elements and --fixtures go together.");
    process.exit(2);
  }
  const pairs = elementsDir
    ? [{ elementsDir, fixtureDir }]
    : [{ elementsDir: join(KIT_COMPONENTS_DIR, "elements"), fixtureDir: ELEMENT_FIXTURE_DIR }, { elementsDir: SAMPLE_ELEMENTS_DIR, fixtureDir: SAMPLE_FIXTURE_DIR }];
  let count = 0;
  const differ = [];
  for (const pair of pairs) {
    const r = await sync({ ...pair, check });
    count += r.count;
    differ.push(...r.differ.map((f) => join(pair.fixtureDir, f)));
  }
  if (check && differ.length > 0) {
    console.error(`These family pages differ from what the builder writes: ${differ.join(", ")}. Run node scripts/build-element-fixtures.mjs.`);
    process.exit(1);
  }
  console.log(check ? `${count} family pages match.` : `Wrote ${count} family pages.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}

#!/usr/bin/env node
// Builds the host page of every piece and variant in tests/fixtures/components from `lazuli add --inline`, the
// fixture LAZULI.md and copy.yaml: <piece>.html and <piece>--<variant>.html, each again as .dark.html with
// data-theme="dark", and <piece>.pt.html with the pt-BR copy (light only).
// A piece whose markup holds no h1 (a section that sits under a page opening) gets a visually hidden page title h1
// before it, so the page has the outline a real page around it would have; a piece with its own h1 gets none.
// The page itself wears the Brand paper (and paper dark on a dark page), so a band shorter than the view sits on the
// page it would sit on, not on the browser's white.
// Every page loads the fonts the Brand lines name from fonts/ beside it (Lora and Geist, both SIL OFL 1.1, licenses in
// that folder), so the pieces measure the same on every system instead of on whatever fonts it has installed.
// The six sections of 1.1 wear the Classic look, the look they had in 1.1; a section new in 1.2 reads the look
// tokens fully and wears Swiss.
// --check writes nothing and exits 1 when a committed page differs from what it would write.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { SECTIONS_1_1, add } from "../src/commands/add.mjs";
import { loadPieces } from "../src/components/load.mjs";
import { brandFont, readLazuliMd } from "../src/project/lazuli-md.mjs";

export const FIXTURE_DIR = fileURLToPath(new URL("../tests/fixtures/components/", import.meta.url));

const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function fill(markup, copy, where) {
  return markup.replace(/\{\{([a-z0-9-]+)\}\}/gi, (_, slot) => {
    if (copy[slot] === undefined) throw new Error(`${where}: copy.yaml has no text for the slot ${slot}`);
    return escape(copy[slot]);
  });
}

// Off screen but read by assistive technology and the heading outline.
const HIDDEN_TITLE_CSS = ".fixture-title { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }";

// The bundled faces, read by relative URL because the pages are opened from disk.
const FONT_FACES = [
  { family: "Lora", file: "lora-latin-400-normal.woff2", weight: "400", style: "normal" },
  { family: "Geist", file: "geist-latin.woff2", weight: "100 900", style: "normal" },
];
const FONT_CSS = FONT_FACES.map((f) => `@font-face { font-family: "${f.family}"; src: url("fonts/${f.file}") format("woff2"); font-weight: ${f.weight}; font-style: ${f.style}; font-display: block; }`).join(" ");

// The page text font is the Brand text font, so the hidden page title is not set in the browser's default serif.
// The page ground from the Brand paper lines, following the same light and dark switches as the tokens.
function groundCss(colors) {
  const hex = (name) => colors.find((c) => c.name.toLowerCase() === name)?.hex;
  const light = hex("paper");
  const dark = hex("paper dark");
  if (!light) return "";
  if (!dark) return ` html { background: ${light}; }`;
  return ` html { background: ${light}; } @media (prefers-color-scheme: dark) { html:not([data-theme="light"]) { background: ${dark}; } } html[data-theme="dark"] { background: ${dark}; }`;
}

function page({ lang, theme, title, pageTitle, section, ground, text }) {
  const body = `body { margin: 0;${text ? ` font-family: ${text};` : ""} }`;
  const needsTitle = !/<h1[\s>]/i.test(section);
  return [
    "<!doctype html>",
    `<html lang="${lang}"${theme ? ` data-theme="${theme}"` : ""}>`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escape(title)}</title>`,
    needsTitle ? `<style>${FONT_CSS} ${body}${ground} ${HIDDEN_TITLE_CSS}</style>` : `<style>${FONT_CSS} ${body}${ground}</style>`,
    "</head>",
    "<body>",
    "<main>",
    ...(needsTitle ? [`<h1 class="fixture-title">${escape(pageTitle)}</h1>`] : []),
    section,
    "</main>",
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

// Every host page as { file, text }, in piece order.
export async function buildPages({ dir = FIXTURE_DIR } = {}) {
  const copyAll = YAML.parse(await readFile(join(dir, "copy.yaml"), "utf8"));
  const { pieces, problems } = await loadPieces();
  if (problems.length > 0) throw new Error(problems.join("\n"));
  const md = await readLazuliMd(dir);
  const ground = groundCss(md.brand?.colors ?? []);
  const text = brandFont(md.brand, "text");
  const pages = [];
  for (const piece of pieces) {
    const copy = copyAll?.[piece.id];
    if (!copy?.en || !copy?.["pt-BR"]) throw new Error(`copy.yaml has no en and pt-BR copy for ${piece.id}`);
    const runs = [
      { name: piece.id, variant: undefined, en: copy.en, label: piece.name },
      ...piece.variants.map((v) => ({ name: `${piece.id}--${v.id}`, variant: v.id, en: { ...copy.en, ...(copy.variants?.[v.id] ?? {}) }, label: `${piece.name}, ${v.id}` })),
    ];
    for (const run of runs) {
      const { markup } = await add({ piece: piece.id, variant: run.variant, look: SECTIONS_1_1.includes(piece.id) ? "Classic" : "Swiss", inline: true, cwd: dir });
      const section = fill(markup, run.en, run.name);
      pages.push({ file: `${run.name}.html`, text: page({ lang: "en", title: `${run.label}, light`, pageTitle: run.label, section, ground, text }) });
      pages.push({ file: `${run.name}.dark.html`, text: page({ lang: "en", theme: "dark", title: `${run.label}, dark`, pageTitle: run.label, section, ground, text }) });
      if (run.variant === undefined) {
        const pt = fill(markup, copy["pt-BR"], `${run.name} pt-BR`);
        pages.push({ file: `${run.name}.pt.html`, text: page({ lang: "pt-BR", title: `${run.label}, pt-BR`, pageTitle: run.label, section: pt, ground, text }) });
      }
    }
  }
  return pages;
}

async function main() {
  const check = process.argv.includes("--check");
  const pages = await buildPages();
  const differ = [];
  for (const { file, text } of pages) {
    const path = join(FIXTURE_DIR, file);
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
  if (check && differ.length > 0) {
    console.error(`These fixture pages differ from what the builder writes: ${differ.join(", ")}. Run node scripts/build-component-fixtures.mjs.`);
    process.exit(1);
  }
  console.log(check ? `${pages.length} fixture pages match.` : `Wrote ${pages.length} fixture pages.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}

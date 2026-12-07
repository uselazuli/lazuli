// The options page render-options writes beside its PNG sheets: <folder>/index.html, one card per option with its
// thumbnails (light, and dark when the option changes in the dark scheme), file name and measures, a check-design
// summary when a report on the option file exists, and a link to the option page. Every link and image source is relative to the folder and encoded segment by
// segment, so the page opens from disk with no server and still works after the folder is moved. With embed, the
// thumbnails are written into the page as data URIs, so the one file can be sent to another device.
// Its look is the kit file sheet-theme.css; nothing about colors or fonts lives here.
import fs from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { sameTarget } from "../project/match.mjs";

const THEME = new URL("./sheet-theme.css", import.meta.url);

// The mark that tells the page written here from an option a person named index.html.
export const GENERATOR = '<meta name="generator" content="Lazuli render-options">';

// An option file of a folder: an HTML file other than index.html, the page written here.
export const isOptionFile = (name) => /\.html$/i.test(name) && name.toLowerCase() !== "index.html";

// An index.html this kit did not write is an option a person named so: the message that refuses it, or null.
export async function foreignIndex(folder, entries) {
  const index = entries.find((e) => e.isFile() && e.name.toLowerCase() === "index.html");
  if (!index || (await fs.readFile(path.join(folder, index.name), "utf8")).includes(GENERATOR)) return null;
  return `${path.join(folder, index.name)} is an option file named index.html; render-options writes its own index.html in the folder. Rename the option (for example option-index.html) and run again.`;
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// The href of a file seen from a folder: relative, with forward slashes, each segment URL-encoded.
// p is the path flavor of both paths (node:path by default; path.win32 or path.posix to read either on any system).
export function relativeHref(folder, file, p = path) {
  return p
    .relative(folder, file)
    .split(/[\\/]/)
    .map((segment) => (segment === ".." ? segment : encodeURIComponent(segment)))
    .join("/");
}

const stem = (file) => path.basename(file, path.extname(file));
// Where the page looks for what sits beside an option: its thumbnail per width and scheme, a check-design report.
export const thumbPath = (folder, file, width, scheme = "light") => path.join(folder, "thumbs", `${stem(file)}-${width}${scheme === "dark" ? "-dark" : ""}.png`);
export const reportPath = (folder, file) => path.join(folder, "reports", `${stem(file)}.json`);

// One line from a check-design JSON report on the option file, with the report's date: the rules that fail, break or
// are declared, and how many hints. null for a report on another page, which is left out with a line through warn.
async function checkSummary(folder, file, option, cwd, warn) {
  let report;
  try {
    report = JSON.parse((await fs.readFile(file, "utf8")).replace(/^﻿/, ""));
  } catch {
    return "check-design report could not be read";
  }
  const target = typeof report?.target === "string" ? report.target : "";
  if (!sameTarget(target, path.join(folder, option), cwd)) {
    warn(`${path.relative(folder, file).split(path.sep).join("/")} is left out of index.html: it is a check-design report on ${target || "no named page"}, not on the option ${option}.`);
    return null;
  }
  const { findings } = report;
  const mtime = statSync(file).mtimeMs;
  if (!Array.isArray(findings)) return "check-design report has no findings";
  const ids = (level) => [...new Set(findings.filter((f) => f?.level === level).map((f) => f.ruleId))];
  const hints = ids("hint").length;
  const parts = [["fails", ids("fail")], ["breaks", ids("break")], ["declared", ids("declared")]].filter(([, list]) => list.length).map(([word, list]) => `${word} ${list.join(", ")}`);
  if (hints) parts.push(`${hints} ${hints === 1 ? "hint" : "hints"}`);
  return `check-design, ${localDate(mtime)}${mtime < statSync(path.join(folder, option)).mtimeMs ? ", older than the option" : ""}: ${parts.length ? parts.join("; ") : "no fails, no hints"}`;
}

const localDate = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

async function imageSrc(folder, file, embed) {
  return embed ? `data:image/png;base64,${(await fs.readFile(file)).toString("base64")}` : relativeHref(folder, file);
}

async function cardHtml(folder, option, widths, embed, cwd, warn) {
  const page = relativeHref(folder, path.join(folder, option.file));
  const name = escape(option.file);
  const links = [];
  const report = reportPath(folder, option.file);
  const summary = existsSync(report) ? await checkSummary(folder, report, option.file, cwd, warn) : null;
  if (summary) links.push(`<li><a href="${escape(relativeHref(folder, report))}">check-design report</a></li>`);
  // The dark reading per width (option.dark: "same" or "differs"), taken from the same file with the dark scheme.
  const dark = (w) => option.dark?.[w] ?? option.dark?.[String(w)];
  const known = widths.filter((w) => dark(w));
  const sameInDark = known.length > 0 && known.every((w) => dark(w) === "same");
  const darkRow = known.some((w) => dark(w) === "differs");
  const figure = async (thumb, alt, caption, missing) =>
    existsSync(thumb)
      ? `<figure><a href="${escape(page)}" tabindex="-1"><img src="${escape(await imageSrc(folder, thumb, embed))}" alt="${alt}"></a><figcaption>${caption}</figcaption></figure>`
      : `<figure><div class="lzo-missing">${missing}</div></figure>`;
  const views = [];
  for (const w of widths) {
    const caption = sameInDark && dark(w) === "same" ? `${w} px, same in dark` : darkRow ? `${w} px, light` : `${w} px`;
    views.push(await figure(thumbPath(folder, option.file, w), `${name} at ${w} px`, caption, `No thumbnail at ${w} px`));
  }
  if (darkRow) {
    for (const w of widths) {
      if (dark(w) === "differs") views.push(await figure(thumbPath(folder, option.file, w, "dark"), `${name} at ${w} px, dark`, `${w} px, dark`, `No dark thumbnail at ${w} px`));
      else if (dark(w) === "same") views.push(await figure(thumbPath(folder, option.file, w), `${name} at ${w} px, dark, the same as light`, `${w} px, dark, the same as light`, `No thumbnail at ${w} px`));
      else views.push(`<figure><div class="lzo-missing">No dark reading at ${w} px</div></figure>`);
    }
  }
  const readings = widths.map((w) => `<h3>At ${w} px</h3><ul>${(option.lines?.[w] ?? option.lines?.[String(w)] ?? ["not measured at this width"]).map((l) => `<li>${escape(l)}</li>`).join("")}</ul>`);
  const cols = widths.map((w) => `${w}fr`).join(" ");
  return [
    `<article class="lzo-option" aria-label="${name}">`,
    `<header><h2><a href="${escape(page)}">${name}</a></h2>${links.length ? `<ul class="lzo-links">${links.join("")}</ul>` : ""}</header>`,
    `<div class="lzo-views" style="--lzo-cols: ${cols}">${views.join("")}</div>`,
    `<div class="lzo-reading">${readings.join("")}${summary ? `<p class="lzo-check">${escape(summary)}</p>` : ""}</div>`,
    `</article>`,
  ].join("\n");
}

// Writes <folder>/index.html and returns its path. options: [{ file, lines: { <width>: [label lines] }, dark: { <width>:
// "same" | "differs" } }]. cwd reads the relative target of a check-design report; warn gets the reports left out.
export async function writeOptionsIndex({ folder, widths, height, options, embed = false, cwd = process.cwd(), warn = (line) => process.stderr.write(`${line}\n`) }) {
  const theme = (await fs.readFile(THEME, "utf8")).trim();
  const cards = [];
  for (const option of options) cards.push(await cardHtml(folder, option, widths, embed, cwd, warn));
  const title = path.basename(folder);
  const count = `${options.length} ${options.length === 1 ? "option" : "options"}`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${GENERATOR}
<title>Options in ${escape(title)}</title>
<style>
${theme}
</style>
</head>
<body>
<main class="lzo-page">
<header class="lzo-head">
<h1>Options in <span class="lzo-code">${escape(title)}</span></h1>
<p>${count} in file order, not ranked. Each picture opens the option. The measures read the first view, ${height} px tall.</p>
</header>
${cards.join("\n")}
</main>
</body>
</html>
`;
  const file = path.join(folder, "index.html");
  await fs.writeFile(file, html);
  return file;
}

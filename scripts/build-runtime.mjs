#!/usr/bin/env node
// Writes the classic build of the motion runtime from the ES module: the same code inside a function, with the
// exported functions set on window.lazuliMotion, so a page opened from disk (file://, where a module script cannot
// load) runs it with a plain <script src>.
//
//   node scripts/build-runtime.mjs            writes components/runtime/lazuli-motion.classic.js
//   node scripts/build-runtime.mjs --check    exits 1 when that file is not what the module gives
//   --out <file>                              another file to write or check
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("../components/runtime/lazuli-motion.js", import.meta.url));
const OUT = fileURLToPath(new URL("../components/runtime/lazuli-motion.classic.js", import.meta.url));

export function classicFrom(source) {
  if (/^\s*import\b/m.test(source)) throw new Error("the runtime module must not import anything");
  const names = [...source.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]);
  // The comments stay in the module, the documented source; the classic build drops whole comment lines.
  // The module's own window.lazuliMotion line is left out: the classic build sets it below.
  const body = source
    .replace(/^export (?=(?:async )?function )/gm, "")
    .replace(/^[ \t]*\/\/.*\n/gm, "")
    .replace(/^if \(!window\.lazuliMotion\) window\.lazuliMotion = .*\n?/m, "");
  if (/^\s*export\b/m.test(body)) throw new Error("only `export function` and `export async function` are supported");
  return [
    "// Generated from lazuli-motion.js by scripts/build-runtime.mjs: edit the module, then run that script.",
    "(function () {",
    '"use strict";',
    body.trimEnd(),
    `window.lazuliMotion = Object.freeze({ ${names.join(", ")} });`,
    "})();",
    "",
  ].join("\n");
}

const args = process.argv.slice(2);
const at = args.indexOf("--out");
const out = at >= 0 ? args[at + 1] : OUT;
// Line endings are read as LF, so a checkout with CRLF compares equal.
const lf = (text) => text?.replace(/\r\n/g, "\n");
const want = classicFrom(lf(await readFile(SOURCE, "utf8")));
if (args.includes("--check")) {
  const have = lf(await readFile(out, "utf8").catch(() => null));
  if (have !== want) {
    process.stderr.write(`${out} is out of date: run node scripts/build-runtime.mjs\n`);
    process.exit(1);
  }
} else {
  await writeFile(out, want);
}

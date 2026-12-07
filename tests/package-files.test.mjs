// The npm package: what `npm pack` would carry, read from a local dry run. The suite runs from a checkout, so
// tests, docs, scripts, evals and CI stay in the repository and out of the package.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { packFileList } from "./helpers/pack.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PKG = JSON.parse(await fs.readFile(path.join(ROOT, "package.json"), "utf8"));
const FILES = ["bin/", "src/", "rules/", "skills/", "agents/", "templates/", "components/", "policy/", "CHANGELOG.md"];
const NPM_ALWAYS = ["package.json", "README.md", "LICENSE"];

let packed;
const packedList = () => (packed ??= packFileList(ROOT));

const underEntry = (p, entry) => (entry.endsWith("/") ? p.startsWith(entry) : p === entry);

test("npm pack carries only package.json, README.md, LICENSE and the files entries", async () => {
  assert.deepEqual(PKG.files, FILES);
  assert.deepEqual(PKG.publishConfig, { access: "public" });
  const list = await packedList();
  const stray = list.filter((p) => !NPM_ALWAYS.includes(p) && !FILES.some((e) => underEntry(p, e)));
  assert.deepEqual(stray, []);
  for (const p of [...NPM_ALWAYS, "CHANGELOG.md"]) assert.ok(list.includes(p), `${p} is not packed`);
});

test("npm pack carries what install and every command read", async () => {
  const list = new Set(await packedList());
  const listDir = async (dir) => (await fs.readdir(path.join(ROOT, dir))).map((f) => `${dir}/${f}`);
  const skills = (await fs.readdir(path.join(ROOT, "skills"), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => `skills/${d.name}/SKILL.md`);
  const areas = (await loadKit({ dirs: [KIT_RULES_DIR] })).areas.map((a) => `rules/${a.area}/_area.yaml`);
  const agents = (await listDir("agents")).filter((p) => /^agents\/lazuli-[^/]+\.md$/.test(p));
  const inPage = (await listDir("src/measure/in-page")).filter((p) => p.endsWith(".js"));
  assert.ok(skills.length > 0 && areas.length > 0 && agents.length > 0 && inPage.length > 0);
  const needed = ["bin/lazuli.mjs", "templates/LAZULI.md", "components/README.md", "components/HYPOTHESES.md", "components/tokens.css", "policy/licenses.yaml", ...skills, ...areas, ...agents, ...inPage];
  assert.deepEqual(needed.filter((p) => !list.has(p)), []);
});

// Relative static and dynamic imports, re-exports and new URL(<relative>, import.meta.url).
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']*)["']/g;
const URL_REF = /new URL\(\s*["'](\.{1,2}\/[^"']*|\.{1,2})["']\s*,\s*import\.meta\.url\s*\)/g;

test("every relative import and new URL(..., import.meta.url) in a packed module resolves to a packed file", async () => {
  const list = await packedList();
  const set = new Set(list);
  const missing = [];
  let refs = 0;
  for (const file of list.filter((p) => /\.(?:mjs|js)$/.test(p))) {
    const text = await fs.readFile(path.join(ROOT, file), "utf8");
    for (const m of [...text.matchAll(IMPORT), ...text.matchAll(URL_REF)]) {
      refs += 1;
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1])).replace(/\/$/, "");
      // A folder reference (the package root, rules) resolves when a packed file sits under it.
      const ok = !target.startsWith("..") && (set.has(target) || target === "." || list.some((p) => p.startsWith(target + "/")));
      if (!ok) missing.push(`${file}: ${m[1]}`);
    }
  }
  assert.ok(refs > 0);
  assert.deepEqual(missing, []);
});

test("no test, doc, script, eval or CI file is packed", async () => {
  const list = await packedList();
  const outside = list.filter((p) => /^(?:tests|docs|scripts|evals|\.github)\//.test(p) || /\.test\.mjs$/.test(p) || p.startsWith("."));
  assert.deepEqual(outside, []);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import "./helpers/home.mjs";
import { SECTIONS_1_1 } from "../src/commands/add.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lf = (s) => s.replace(/\r\n/g, "\n");
const readme = lf(await readFile(join(root, "README.md"), "utf8"));

const ORDER = [
  "# Lazuli",
  "## Status",
  "## If you are a designer",
  "## If you build software and are not a designer",
  "## Install",
  "## Areas",
  "## Commands",
  "## What the report shows",
  "## How rules work",
  "## Hooks",
  "## Blind first look and the reviewer",
  "## Tests",
  "## Changelog",
  "## License",
];

// The body of one `## ` section, up to the next `## ` heading.
function section(text, heading) {
  const lines = text.split("\n");
  const start = lines.indexOf(heading);
  if (start === -1) return null;
  const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  return lines.slice(start + 1, end === -1 ? undefined : end).join("\n");
}

// Headings outside fenced code blocks.
function headings(text) {
  let fence = false;
  const out = [];
  for (const l of text.split("\n")) {
    if (/^```/.test(l)) fence = !fence;
    else if (!fence && /^#{1,2} /.test(l)) out.push(l);
  }
  return out;
}

test("README sections come in the planned order", () => {
  assert.deepEqual(headings(readme), ORDER);
});

test("the status section carries the no-claim sentence and the paid-features sentence", () => {
  const body = section(readme, "## Status");
  assert.ok(body, "## Status");
  assert.ok(body.includes("1.2.0"), "version");
  assert.ok(body.includes("Nothing here claims that the kit improves your design: that is what the blind test is for, and its results will be published, losses included."));
  assert.ok(body.includes("`ask-the-jury` (Jury) and Studio are planned paid features and are not part of v1.0."));
  assert.ok(/hypothesis/.test(body) && /norm/.test(body), "hypothesis or norm");
  assert.ok(body.includes("no usage limit"), "no usage limit");
});

test("the designer section names director and the developer section names delegate", () => {
  const designer = section(readme, "## If you are a designer");
  const dev = section(readme, "## If you build software and are not a designer");
  assert.ok(designer && dev);
  assert.ok(designer.includes("director") && designer.includes("check-design"), "designer");
  for (const n of ["set-goals", "show-options", "create", "improve", "break-a-rule", "review-design", "explain-decisions"]) assert.ok(designer.includes(n), n);
  assert.ok(dev.includes("delegate") && dev.includes("check-design") && dev.includes("check-goals"), "developer");
  for (const code of ["0", "1", "2"]) assert.ok(new RegExp(`\\b${code}\\b`).test(dev), `exit code ${code}`);
  assert.ok(/hook/.test(dev), "post-edit hook");
});

test("README and CHANGELOG use no quality claim word", async () => {
  const claim = /\b(premium|award-winning|world-class|best-in-class|stunning|beautiful|guaranteed|state-of-the-art|cutting-edge)\b/i;
  assert.equal(readme.match(claim), null);
  let changelog = null;
  try {
    changelog = await readFile(join(root, "CHANGELOG.md"), "utf8");
  } catch {}
  if (changelog !== null) assert.equal(changelog.match(claim), null);
});

test("the intro claims only what the kit holds: a break is logged with its planned check, the effect is left to people", () => {
  const intro = readme.split("\n## ")[0];
  assert.ok(intro.includes("leaves the effect itself to a separate reviewer or a test with people"), "thesis");
  assert.ok(intro.includes("the check planned for it when the break is logged (a measurement, a separate reviewer or a test with people)"), "golden facet");
  for (const n of ["cost is stated", "measured after", "checks that hypothesis", "checked after"]) assert.ok(!intro.includes(n), n);
});

test("the hypothesis_keys bullet credits the area pages, not the report", () => {
  const bullet = section(readme, "## How rules work").split("\n").find((l) => l.startsWith("- `hypothesis_keys`"));
  assert.ok(bullet, "hypothesis_keys bullet");
  assert.ok(bullet.includes("The area pages in `docs/areas`") && !/\bthe report\b/i.test(bullet), bullet);
});

test("README stays under 220 lines", () => {
  assert.ok(readme.split("\n").length < 220, `${readme.split("\n").length} lines`);
});

test("every relative link in README resolves", async () => {
  const links = [...readme.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((u) => !/^[a-z][a-z0-9+.-]*:/i.test(u) && !u.startsWith("#"));
  assert.ok(links.length > 0, "README has relative links");
  for (const u of links) await access(join(root, decodeURI(u.split("#")[0])));
});

const readJson = async (p) => JSON.parse(await readFile(join(root, p), "utf8"));

test("package.json, plugin.json, the lockfile and the README status are at 1.2.0", async () => {
  const pkg = await readJson("package.json");
  assert.equal(pkg.version, "1.2.0");
  assert.equal((await readJson(".claude-plugin/plugin.json")).version, "1.2.0");
  const lock = await readJson("package-lock.json");
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[""].version, pkg.version);
  assert.ok(section(readme, "## Status").includes(`Version ${pkg.version}.`), "README status version");
  assert.deepEqual(pkg.repository, { type: "git", url: "git+https://github.com/uselazuli/lazuli.git" });
});

test("the first CHANGELOG version is the package version", async () => {
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const pkg = await readJson("package.json");
  assert.equal(changelog.split("\n")[0], "# Changelog");
  const versions = [...changelog.matchAll(/^## (\S+)/gm)].map((m) => m[1]);
  assert.equal(versions[0], pkg.version);
  assert.deepEqual(versions, ["1.2.0", "1.1.1", "1.1.0", "1.0.5", "1.0.4", "1.0.3", "1.0.2", "1.0.1", "1.0.0", "0.1.0"]);
  assert.ok(changelog.includes("## 0.1.0 (not published)"), "0.1.0 was never published");
  assert.ok(!new RegExp(`^## ${pkg.version.replaceAll(".", "\\.")}.*\\d{4}-\\d{2}-\\d{2}`, "m").test(changelog), "no date until the owner sets one");
  for (const h of ["### Areas", "### Commands", "### Agent helpers", "### Not in this version", "### Known limits"]) assert.ok(changelog.includes(`\n${h}\n`), h);
});

test("the CHANGELOG names every area, command and helper", async () => {
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const { loadKit } = await import(pathToFileURL(join(root, "src/rules/load.mjs")).href);
  const { COMMANDS, HELPERS } = await import(pathToFileURL(join(root, "src/commands/catalog.mjs")).href);
  const kit = await loadKit({ dirs: [join(root, "rules")] });
  const v1 = changelog.split(/^## 0\.1\.0/m)[0];
  for (const a of kit.areas) assert.ok(v1.includes(`- **${a.title}**: ${a.summary}`), a.area);
  for (const c of COMMANDS.filter((x) => x.available)) assert.ok(v1.includes(`- \`${c.name}\``), c.name);
  for (const h of HELPERS) assert.ok(v1.includes(`- \`${h.name}\``), h.name);
  assert.ok(v1.includes("ask-the-jury") && v1.includes("Studio"), "paid and planned");
  assert.ok(readme.includes("[`CHANGELOG.md`](CHANGELOG.md)"), "README links the CHANGELOG");
});

test("the CHANGELOG lists the Setup commands exactly as --help does, and the hook line names motion and content", async () => {
  const { execFileSync } = await import("node:child_process");
  const help = lf(execFileSync(process.execPath, [join(root, "bin", "lazuli.mjs"), "--help"], { encoding: "utf8" }));
  const rows = help.split("\nSetup:\n")[1].split("\n").filter((l) => l.trim()).map((l) => l.trim().split(/\s{2,}/));
  assert.ok(rows.length >= 2, "Setup rows");
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const v1 = changelog.split(/^## 0\.1\.0/m)[0];
  assert.ok(v1.includes("\n### Setup\n"), "### Setup");
  for (const [name, summary] of rows) assert.ok(v1.includes(`- \`${name}\`: ${summary}`), name);
  const hook = v1.split("\n").find((l) => l.startsWith("- The post-edit hook"));
  assert.ok(hook && /motion and content/.test(hook) && hook.includes("--area content"), hook);
});

test("README install starts with npm i -g @uselazuli/cli then lazuli install", () => {
  const body = section(readme, "## Install");
  const a = body.indexOf("npm i -g @uselazuli/cli");
  const b = body.indexOf("lazuli install");
  assert.ok(a >= 0 && b > a, "global install comes first, then lazuli install");
  assert.ok(body.includes("After `npm update -g @uselazuli/cli`, run `lazuli install` again so the copied skills match."));
  assert.ok(body.includes("npx @uselazuli/cli check-design ./index.html"));
  assert.ok(/`install` needs the global package/.test(body), "install needs the global package");
  assert.ok(body.includes("From a checkout"));
});

test("README no longer says the package is not published", () => {
  assert.ok(!readme.includes("The npm package is not published yet."));
  assert.ok(readme.split("\n").length < 220, "README under 220 lines");
});

test("CHANGELOG 1.0.1 has Fixed, Added and Install", async () => {
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const body = changelog.slice(changelog.indexOf("## 1.0.1"), changelog.indexOf("## 1.0.0"));
  for (const h of ["### Fixed", "### Added", "### Install"]) assert.ok(body.includes(`\n${h}\n`), h);
});

test("CHANGELOG 1.0.2 has Added and Fixed", async () => {
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const body = changelog.slice(changelog.indexOf("## 1.0.2"), changelog.indexOf("## 1.0.1"));
  for (const h of ["### Added", "### Fixed"]) assert.ok(body.includes(`\n${h}\n`), h);
  assert.ok(!body.includes(String.fromCharCode(0x2014)), "no em dash");
});

test("CHANGELOG 1.0.3 has Added and Fixed", async () => {
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const body = changelog.slice(changelog.indexOf("## 1.0.3"), changelog.indexOf("## 1.0.2"));
  for (const h of ["### Added", "### Fixed"]) assert.ok(body.includes(`\n${h}\n`), h);
  assert.ok(!body.includes(String.fromCharCode(0x2014)), "no em dash");
});

test("CHANGELOG 1.0.5 has Added and Fixed, names doctor and the README points to it", async () => {
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const body = changelog.slice(changelog.indexOf("## 1.0.5"), changelog.indexOf("## 1.0.4"));
  for (const h of ["### Added", "### Fixed"]) assert.ok(body.includes(`\n${h}\n`), h);
  assert.ok(body.includes("- `doctor`: "), "doctor");
  assert.ok(!body.includes(String.fromCharCode(0x2014)), "no em dash");
  assert.ok(readme.split("\n## ")[0].includes("If something fails, run `lazuli doctor`"), "quick start names doctor");
});

test("CHANGELOG 1.1.0 has Added, Changed and Fixed, in plain words", async () => {
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const body = changelog.slice(changelog.indexOf("## 1.1.0"), changelog.indexOf("## 1.0.5"));
  for (const h of ["### Added", "### Changed", "### Fixed"]) assert.ok(body.includes(`
${h}
`), h);
  for (const w of ["`lazuli add`", "`record-library`", "`check-licenses`", "`measure-reference`", "`lazuli doctor`", "stops at its time limit (40 minutes, 80 on macOS)"]) assert.ok(body.includes(w), w);
  assert.ok(!body.includes(String.fromCharCode(0x2014)), "no em dash");
});

test("the pieces image sits right after the badges, light and dark, and both files exist under 1 MB", async () => {
  const lines = readme.split("\n");
  const badges = lines.findIndex((l) => l.includes("img.shields.io"));
  const at = lines.findIndex((l) => l.includes("pieces-light.png"));
  assert.ok(badges >= 0 && at > badges && at < lines.indexOf("# Lazuli"), "after the badges, before # Lazuli");
  assert.ok(lines.slice(badges + 1, at).every((l) => l.trim() === ""), "nothing between the badges and the pieces");
  const block = lines[at];
  const base = "https://raw.githubusercontent.com/uselazuli/lazuli/main/docs/assets/readme/";
  assert.ok(block.includes(`<source media="(prefers-color-scheme: dark)" srcset="${base}pieces-dark.png">`), "dark source");
  assert.ok(block.includes(`<img src="${base}pieces-light.png"`), "light image");
  assert.ok(block.includes('width="100%"'), "width");
  const alt = /alt="([^"]+)"/.exec(block)?.[1] ?? "";
  const { loadPieces } = await import(pathToFileURL(join(root, "src/components/load.mjs")).href);
  // The image shows the sections of 1.1; each of them is still a piece of the kit.
  const all = (await loadPieces()).pieces;
  assert.deepEqual(SECTIONS_1_1.filter((id) => !all.some((p) => p.id === id)), [], "every 1.1 section is a piece");
  const pieces = all.filter((p) => SECTIONS_1_1.includes(p.id));
  for (const p of pieces) {
    assert.ok(new RegExp(`(?:^|[ ,])${p.id}(?=[ ,.:])`).test(alt), p.id);
    for (const v of p.variants) assert.ok(alt.includes(`${v.id} breaks ${v.breaks}`), `${v.id} breaks ${v.breaks}`);
  }
  assert.ok(!alt.includes("first view"), "the cells are cropped, not first views");
  const { stat } = await import("node:fs/promises");
  for (const f of ["pieces-light.png", "pieces-dark.png"]) {
    const { size } = await stat(join(root, "docs/assets/readme", f));
    assert.ok(size < 1024 * 1024, `${f}: ${size} bytes`);
  }
});

test("CHANGELOG 1.1.1 names the fix to the open and its time cost", async () => {
  const changelog = lf(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  const body = changelog.slice(changelog.indexOf("## 1.1.1"), changelog.indexOf("## 1.1.0"));
  assert.ok(body.includes("\n### Fixed\n"), "Fixed");
  assert.ok(body.includes("stay still at the top for half a second"), "rest window");
  assert.ok(body.includes("This costs time only; readings do not change."), "time cost");
  assert.ok(!body.includes(String.fromCharCode(0x2014)), "no em dash");
});

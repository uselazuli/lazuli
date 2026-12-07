import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startProject } from "../src/commands/start-project.mjs";
import { install } from "../src/commands/install.mjs";

// install writes its record under LAZULI_HOME: never the real home folder in a test.
process.env.LAZULI_HOME = await mkdtemp(join(tmpdir(), "lazuli-home-"));
const testHome = process.env.LAZULI_HOME;
after(() => rm(testHome, { recursive: true, force: true }));

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const HEADINGS = [
  "## Product",
  "## Audience",
  "## Brand",
  "## Platform and constraints",
  "## Language",
  "## Voice",
  "## Mode",
  "## Idea",
  "## Goals",
  "## Breaks",
  "## Decisions",
  "## Learned rules",
];

test("startProject creates LAZULI.md with all headings", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-sp-"));
  const result = await startProject({ cwd });
  assert.equal(result.created, true);
  assert.equal(result.path, join(cwd, "LAZULI.md"));
  const text = await readFile(result.path, "utf8");
  let last = -1;
  for (const h of HEADINGS) {
    const at = text.indexOf(`\n${h}\n`);
    assert.ok(at > last, `${h} missing or out of order`);
    last = at;
  }
  assert.match(text, /^(director|delegate)$/m);
});

test("startProject with a mode writes it under ## Mode", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-sp-"));
  await startProject({ cwd, mode: "delegate" });
  const text = await readFile(join(cwd, "LAZULI.md"), "utf8");
  assert.match(text, /\n## Mode\n\ndelegate\n/);
  assert.ok(!/\n## Mode\n\ndirector\n/.test(text));
});

test("start-project --mode delegate writes delegate under ## Mode", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-sp-"));
  const r = spawnSync(process.execPath, [bin, "start-project", "--mode", "delegate"], { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(await readFile(join(cwd, "LAZULI.md"), "utf8"), /\n## Mode\n\ndelegate\n/);
});

test("start-project --mode other exits 2", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-sp-"));
  const r = spawnSync(process.execPath, [bin, "start-project", "--mode", "other"], { cwd, encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--mode needs director or delegate\./);
  await assert.rejects(readFile(join(cwd, "LAZULI.md"), "utf8"));
});

test("start-project --mode leaves an existing LAZULI.md and says so", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-sp-"));
  await writeFile(join(cwd, "LAZULI.md"), "mine", "utf8");
  const r = spawnSync(process.execPath, [bin, "start-project", "--mode", "delegate"], { cwd, encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /left untouched\. Its mode was not changed\./);
  assert.equal(await readFile(join(cwd, "LAZULI.md"), "utf8"), "mine");
});

test("startProject never overwrites", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-sp-"));
  await writeFile(join(cwd, "LAZULI.md"), "mine", "utf8");
  const result = await startProject({ cwd });
  assert.equal(result.created, false);
  assert.equal(await readFile(join(cwd, "LAZULI.md"), "utf8"), "mine");
});

test("install copies skills and rules into the target", async () => {
  const target = await mkdtemp(join(tmpdir(), "lazuli-in-"));
  const done = await install({ target });
  const names = (await readdir(target)).sort();
  for (const n of [
    "lazuli",
    "lazuli-color-palette-by-intent",
    "lazuli-color-screen-review",
    "lazuli-color-context-and-culture",
    "lazuli-color-states-and-signals",
  ]) {
    assert.ok(names.includes(n), n);
    assert.ok((await stat(join(target, n, "SKILL.md"))).isFile(), `${n}/SKILL.md`);
  }
  assert.ok((await stat(join(target, "lazuli", "rules", "color", "create.yaml"))).isFile());
  assert.ok((await stat(join(target, "lazuli", "components", "tokens.css"))).isFile());
  assert.ok((await stat(join(target, "lazuli", "policy", "licenses.yaml"))).isFile());
  assert.ok(Array.isArray(done) && done.length >= 5);
});

test("install writes KIT_PATH (the kit root) and the LAZULI.md template", async () => {
  const target = await mkdtemp(join(tmpdir(), "lazuli-in-"));
  await install({ target });
  const kit = (await readFile(join(target, "lazuli", "KIT_PATH"), "utf8")).trim();
  const repoRoot = fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, "");
  assert.equal(kit.toLowerCase(), repoRoot.toLowerCase());
  assert.ok((await stat(join(kit, "bin", "lazuli.mjs"))).isFile());
  const tpl = await readFile(join(target, "lazuli", "templates", "LAZULI.md"), "utf8");
  assert.match(tpl, /## Goals/);
});

test("install refuses a target inside the kit repo and creates nothing", async () => {
  const repoRoot = fileURLToPath(new URL("..", import.meta.url));
  const inside = join(repoRoot, ".lazuli-install-target-test");
  await assert.rejects(install({ target: inside }), /inside the Lazuli kit/);
  await assert.rejects(stat(inside), { code: "ENOENT" });
});

test("install refuses a destination that contains the kit and deletes nothing", async () => {
  const target = await mkdtemp(join(tmpdir(), "lazuli-kitdest-"));
  const kit = join(target, "lazuli"); // a checkout cloned as <target>/lazuli
  await mkdir(join(kit, "skills", "lazuli"), { recursive: true });
  await mkdir(join(kit, "rules"), { recursive: true });
  await mkdir(join(kit, "templates"), { recursive: true });
  await writeFile(join(kit, "skills", "lazuli", "SKILL.md"), "x", "utf8");
  await assert.rejects(install({ target, kitRoot: kit }), /is or contains the Lazuli kit/);
  assert.ok((await stat(join(kit, "skills", "lazuli", "SKILL.md"))).isFile());
});

test("install is repeatable (replaces old copies)", async () => {
  const target = await mkdtemp(join(tmpdir(), "lazuli-in-"));
  await install({ target });
  await writeFile(join(target, "lazuli", "stale.txt"), "x", "utf8");
  await install({ target });
  assert.deepEqual((await readdir(join(target, "lazuli"))).includes("stale.txt"), false);
});

test("cli start-project creates the file, then reports it exists (exit 0)", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-cli-"));
  const run = () => spawnSync(process.execPath, [bin, "start-project"], { cwd, encoding: "utf8" });
  const a = run();
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /LAZULI\.md/);
  const b = run();
  assert.equal(b.status, 0, b.stderr);
  assert.match(b.stdout, /already exists/);
});

test("cli install --target prints installed folders", async () => {
  const target = await mkdtemp(join(tmpdir(), "lazuli-cli-in-"));
  const r = spawnSync(process.execPath, [bin, "install", "--target", target], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /lazuli-color-palette-by-intent/);
});

const AGENT_FILES = ["lazuli-design-reviewer.md", "lazuli-first-look.md", "lazuli-task-tester.md"];

test("install copies the agents next to a skills folder", async () => {
  const base = await mkdtemp(join(tmpdir(), "lazuli-ag-"));
  const target = join(base, "skills");
  const done = await install({ target });
  assert.deepEqual((await readdir(join(base, "agents"))).sort(), AGENT_FILES);
  for (const f of AGENT_FILES) assert.ok(done.includes(join(base, "agents", f)), f);
});

test("install with another target keeps agents inside it", async () => {
  const base = await mkdtemp(join(tmpdir(), "lazuli-ag-"));
  const target = join(base, "somewhere");
  await install({ target });
  assert.deepEqual((await readdir(join(target, "lazuli", "agents"))).sort(), AGENT_FILES);
  await assert.rejects(stat(join(base, "agents")), { code: "ENOENT" });
});

test("install leaves other agent files alone and honors agentsTarget", async () => {
  const base = await mkdtemp(join(tmpdir(), "lazuli-ag-"));
  const target = join(base, "skills");
  await mkdir(join(base, "agents"));
  await writeFile(join(base, "agents", "mine.md"), "mine", "utf8");
  await writeFile(join(base, "agents", "lazuli-first-look.md"), "old", "utf8");
  await install({ target });
  assert.equal(await readFile(join(base, "agents", "mine.md"), "utf8"), "mine");
  assert.notEqual(await readFile(join(base, "agents", "lazuli-first-look.md"), "utf8"), "old");
  const elsewhere = join(base, "elsewhere");
  await install({ target: join(base, "t2"), agentsTarget: elsewhere });
  assert.deepEqual((await readdir(elsewhere)).sort(), AGENT_FILES);
});

test("install refuses an agents folder that is a symlink or inside the kit", async () => {
  const repoRoot = fileURLToPath(new URL("..", import.meta.url));
  const base = await mkdtemp(join(tmpdir(), "lazuli-ag-"));
  await assert.rejects(install({ target: join(base, "skills"), agentsTarget: join(repoRoot, "agents") }), /inside the Lazuli kit/);
});

test("cli install prints where the agents went and accepts --agents-target", async () => {
  const base = await mkdtemp(join(tmpdir(), "lazuli-ag-"));
  const r = spawnSync(process.execPath, [bin, "install", "--target", join(base, "x")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /lazuli-first-look\.md/);
  assert.match(r.stdout, /move them/i);
  const r2 = spawnSync(process.execPath, [bin, "install", "--target", join(base, "y"), "--agents-target", join(base, "ag")], { encoding: "utf8" });
  assert.equal(r2.status, 0, r2.stderr);
  assert.deepEqual((await readdir(join(base, "ag"))).sort(), AGENT_FILES);
});

test("the template has the new audience line and the Do guidance", async () => {
  const tpl = await readFile(fileURLToPath(new URL("../templates/LAZULI.md", import.meta.url)), "utf8");
  assert.ok(tpl.includes("Who uses it, their age range, country, device and context of use. The simulated task walks the main task as this person."));
  assert.ok(tpl.includes("Do: is written as a task a person can try on that page (for example book a first visit)."));
});

test("the template has the Brand token comment and the goal Size line", async () => {
  const tpl = (await readFile(fileURLToPath(new URL("../templates/LAZULI.md", import.meta.url)), "utf8")).replace(/\r\n/g, "\n");
  const brand = tpl.slice(tpl.indexOf("## Brand"), tpl.indexOf("## Platform and constraints"));
  for (const line of ["- Color: ink #1a1a1a", "- Font: Inter", "- Symbol: brand/symbol.svg", "- Symbol: brand/symbol-small.svg (up to 32 px)", "Every color, font and symbol of a derived piece is read from these lines."]) {
    assert.ok(brand.includes(line), line);
  }
  // The sample lines sit inside a comment, so a fresh file declares no token.
  assert.ok(brand.indexOf("<!--") < brand.indexOf("- Color: ink #1a1a1a") && brand.indexOf("-->") > brand.indexOf("(up to 32 px)"));
  assert.ok(tpl.includes("  - Size: (derived pieces only: the canvas in pixels, 1200x630, or square sizes 16, 32, 180, 512)\n"));
});

test("install refuses a kit inside the npx cache and writes nothing", async () => {
  const { isEphemeralKit } = await import("../src/commands/install.mjs");
  const base = await mkdtemp(join(tmpdir(), "lazuli-npx-"));
  const kit = join(base, "_npx", "abc123", "node_modules", "@uselazuli", "cli");
  await mkdir(join(kit, "skills", "lazuli"), { recursive: true });
  await mkdir(join(kit, "rules"), { recursive: true });
  await mkdir(join(kit, "templates"), { recursive: true });
  await writeFile(join(kit, "skills", "lazuli", "SKILL.md"), "x", "utf8");
  assert.equal(isEphemeralKit(kit), true);
  assert.equal(isEphemeralKit(join(base, "node_modules", "@uselazuli", "cli")), false);
  const target = join(base, "target");
  await assert.rejects(install({ target, kitRoot: kit }), (err) => {
    assert.equal(err.code, "INSTALL_EPHEMERAL");
    assert.equal(err.message, "Lazuli is running from the npx cache, which npm can clear at any time. Install it for good first: npm i -g @uselazuli/cli, then run lazuli install.");
    return true;
  });
  await assert.rejects(stat(target), { code: "ENOENT" });
});

test("install from a folder with spaces writes that path to KIT_PATH", async () => {
  const base = await mkdtemp(join(tmpdir(), "lazuli sp "));
  const kit = join(base, "my kit", "node_modules", "@uselazuli", "cli");
  await mkdir(join(kit, "skills", "lazuli"), { recursive: true });
  await mkdir(join(kit, "rules"), { recursive: true });
  await mkdir(join(kit, "templates"), { recursive: true });
  await mkdir(join(kit, "components"), { recursive: true });
  await mkdir(join(kit, "policy"), { recursive: true });
  await writeFile(join(kit, "skills", "lazuli", "SKILL.md"), "x", "utf8");
  const target = join(base, "skills");
  await install({ target, kitRoot: kit });
  assert.equal((await readFile(join(target, "lazuli", "KIT_PATH"), "utf8")).trim(), kit);
});

test("lazuli install run from a kit path with _npx prints the refusal and exits 2", async () => {
  const { cp, symlink, rmdir } = await import("node:fs/promises");
  const root = fileURLToPath(new URL("..", import.meta.url));
  const base = await mkdtemp(join(tmpdir(), "lazuli-npxcli-"));
  const kit = join(base, "_npx", "abc", "node_modules", "@uselazuli", "cli");
  await mkdir(kit, { recursive: true });
  await cp(join(root, "bin"), join(kit, "bin"), { recursive: true });
  await cp(join(root, "src"), join(kit, "src"), { recursive: true });
  await cp(join(root, "rules"), join(kit, "rules"), { recursive: true });
  await writeFile(join(kit, "package.json"), '{"type":"module"}', "utf8");
  await symlink(join(root, "node_modules"), join(kit, "node_modules"), "junction");
  const target = join(base, "target");
  try {
    const r = spawnSync(process.execPath, [join(kit, "bin", "lazuli.mjs"), "install", "--target", target], { encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /Lazuli is running from the npx cache, which npm can clear at any time\. Install it for good first: npm i -g @uselazuli\/cli, then run lazuli install\./);
    await assert.rejects(stat(target), { code: "ENOENT" });
  } finally {
    await rmdir(join(kit, "node_modules")).catch(() => {});
  }
});

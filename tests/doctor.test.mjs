import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, lstat, mkdir, mkdtemp, readdir, readFile, rm, rmdir, symlink, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { doctor, executableOf, formatDoctor, meetsEngine } from "../src/commands/doctor.mjs";
import { install, listAgents, listSkills } from "../src/commands/install.mjs";

// install writes its record under LAZULI_HOME: never the real home folder in a test.
process.env.LAZULI_HOME = await mkdtemp(path.join(os.tmpdir(), "lazuli-home-"));
const testHome = process.env.LAZULI_HOME;
after(() => rm(testHome, { recursive: true, force: true }));

const kitRoot = fileURLToPath(new URL("..", import.meta.url));
const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const CHROME = String.raw`C:\Program Files\Google\Chrome\Application\chrome.exe`;

// A stand-in for a launched browser: the version and the command line Chromium reports.
const fakeLaunch = (commandLine) => async () => ({
  version: () => "150.0.1",
  newBrowserCDPSession: async () => ({ send: async (method) => (method === "SystemInfo.getInfo" ? { commandLine } : {}) }),
  close: async () => {},
});
const noLaunch = async () => {
  throw new Error("Executable does not exist");
};

async function scratch() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "lazuli-doctor-"));
  const target = path.join(dir, "home", ".claude", "skills");
  const cwd = path.join(dir, "project");
  await mkdir(cwd, { recursive: true });
  // Claude Code's plugin list and the install record: both absent unless a test writes them.
  const pluginsFile = path.join(dir, "home", ".claude", "plugins", "installed_plugins.json");
  const installsFile = path.join(dir, "home", ".lazuli", "installs.json");
  return { dir, target, cwd, agents: path.join(dir, "home", ".claude", "agents"), pluginsFile, installsFile };
}

// Lays out what lazuli install leaves: a SKILL.md per kit skill and the agent files beside the skills folder.
async function installed({ target, agents }) {
  for (const s of await listSkills(kitRoot)) {
    await mkdir(path.join(target, s), { recursive: true });
    await writeFile(path.join(target, s, "SKILL.md"), "x");
  }
  await mkdir(agents, { recursive: true });
  for (const a of await listAgents(kitRoot)) await writeFile(path.join(agents, a), "x");
}

const byName = (r, name) => r.checks.find((c) => c.name === name);

test("meetsEngine reads a >= range against a Node version", () => {
  assert.equal(meetsEngine("22.1.0", ">=22.1"), true);
  assert.equal(meetsEngine("22.23.4", ">=22.1"), true);
  assert.equal(meetsEngine("24.0.0", ">=22.1"), true);
  assert.equal(meetsEngine("22.0.9", ">=22.1"), false);
  assert.equal(meetsEngine("20.11.1", ">=22.1"), false);
  assert.equal(meetsEngine("v22.1.0", ">= 22.1.0"), true);
  assert.equal(meetsEngine("22.1.0", "^22"), null);
});

test("executableOf takes the program from a quoted or an unquoted command line", () => {
  assert.equal(executableOf(`"${CHROME}" --disable-field-trial-config --headless`), CHROME);
  assert.equal(executableOf("/opt/google/chrome/chrome --disable-field-trial-config"), "/opt/google/chrome/chrome");
  assert.equal(executableOf("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --no-first-run"), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  assert.equal(executableOf(""), "");
});

test("everything in place: ok, the browser path, the install counts and LAZULI.md as information", async () => {
  const s = await scratch();
  try {
    await installed(s);
    await writeFile(path.join(s.cwd, "LAZULI.md"), "# Project\n");
    const r = await doctor({ cwd: s.cwd, kitRoot, target: s.target, installsFile: s.installsFile, pluginsFile: s.pluginsFile, nodeVersion: "22.1.0", launch: fakeLaunch(`"${CHROME}" --headless`) });
    assert.equal(r.ok, true);
    assert.deepEqual(r.checks.map((c) => [c.name, c.ok, c.required]), [
      ["node", true, true],
      ["playwright-core", true, true],
      ["browser", true, true],
      ["install", true, true],
      ["LAZULI.md", true, false],
    ]);
    assert.equal(byName(r, "node").detail, "Node 22.1.0 (the kit needs >=22.1)");
    assert.equal(byName(r, "browser").detail, `Chrome or Edge 150.0.1 at ${CHROME}`);
    const skills = (await listSkills(kitRoot)).length;
    const agents = (await listAgents(kitRoot)).length;
    assert.equal(byName(r, "install").detail, `Installed for Claude Code: ${skills} skills in ${s.target}, ${agents} agents in ${s.agents} (found in the default folder)`);
    assert.equal(byName(r, "LAZULI.md").detail, `LAZULI.md found in ${s.cwd}`);
    assert.ok(r.checks.every((c) => c.fix === undefined));
    const text = formatDoctor(r);
    assert.equal(text.split("\n").length, 1 + r.checks.length + 1, text);
    assert.ok(text.endsWith("\nEverything the kit needs is in place."), text);
  } finally {
    await rm(s.dir, { recursive: true, force: true });
  }
});

test("an old Node, a playwright-core that does not load and no install: each is missing with its fix", async () => {
  const s = await scratch();
  try {
    let launched = false;
    const r = await doctor({
      cwd: s.cwd,
      kitRoot,
      target: s.target,
      installsFile: s.installsFile,
      pluginsFile: s.pluginsFile,
      nodeVersion: "20.11.1",
      loadPlaywright: async () => {
        throw new Error("Cannot find package 'playwright-core'");
      },
      launch: async () => {
        launched = true;
        throw new Error("never called");
      },
    });
    assert.equal(r.ok, false);
    assert.equal(launched, false, "no browser is looked for without playwright-core");
    assert.deepEqual(byName(r, "node"), { name: "node", required: true, ok: false, detail: "Node 20.11.1 (the kit needs >=22.1)", fix: "Install Node 22.1 or newer (nodejs.org), then run lazuli doctor again." });
    assert.equal(byName(r, "playwright-core").detail, "playwright-core does not load: Cannot find package 'playwright-core'");
    assert.equal(byName(r, "playwright-core").fix, "Install the kit again: npm i -g @uselazuli/cli (from a checkout: npm ci).");
    assert.equal(byName(r, "browser").ok, false);
    assert.equal(byName(r, "browser").fix, "Fix playwright-core first (see above).");
    const install = byName(r, "install");
    assert.equal(install.ok, false);
    assert.equal(install.detail, `Not installed for Claude Code: no install recorded in ${s.installsFile}; ${(await listSkills(kitRoot)).length} of ${(await listSkills(kitRoot)).length} skills missing in ${s.target}; ${(await listAgents(kitRoot)).length} of ${(await listAgents(kitRoot)).length} agents missing in ${s.agents}; Claude Code's plugin list ${s.pluginsFile} could not be read`);
    assert.equal(install.fix, "Run lazuli install (it copies the skills to ~/.claude/skills and the agents to ~/.claude/agents).");
    // LAZULI.md is information only, never a failure.
    assert.deepEqual(byName(r, "LAZULI.md"), { name: "LAZULI.md", required: false, ok: true, detail: `No LAZULI.md in ${s.cwd}; run lazuli start-project in your project folder to create one` });
    const text = formatDoctor(r);
    assert.ok(text.includes("\n  missing  Node 20.11.1 (the kit needs >=22.1)\n           Fix: Install Node 22.1 or newer (nodejs.org), then run lazuli doctor again.\n"), text);
    assert.ok(text.includes("\n  info     No LAZULI.md in "), text);
    assert.ok(text.endsWith("\n4 required items are missing; fix them and run lazuli doctor again."), text);
  } finally {
    await rm(s.dir, { recursive: true, force: true });
  }
});

test("no Chrome or Edge: the browser is missing with its fix; one missing skill fails the install", async () => {
  const s = await scratch();
  try {
    await installed(s);
    const [first] = await listSkills(kitRoot);
    await rm(path.join(s.target, first), { recursive: true });
    const r = await doctor({ cwd: s.cwd, kitRoot, target: s.target, installsFile: s.installsFile, pluginsFile: s.pluginsFile, nodeVersion: "22.1.0", launch: noLaunch });
    assert.equal(r.ok, false);
    assert.deepEqual(byName(r, "browser"), { name: "browser", required: true, ok: false, detail: "No Chrome or Edge found", fix: "Install Google Chrome or Microsoft Edge, then run lazuli doctor again." });
    assert.deepEqual(byName(r, "install").missing, [first]);
    assert.ok(formatDoctor(r).endsWith("\n2 required items are missing; fix them and run lazuli doctor again."));
  } finally {
    await rm(s.dir, { recursive: true, force: true });
  }
});

test("lazuli doctor exits 2 on an unknown argument and prints its usage", () => {
  for (const arg of ["--fix", "now"]) {
    const r = spawnSync(process.execPath, [bin, "doctor", arg], { encoding: "utf8", timeout: 90000 });
    assert.equal(r.status, 2, r.stderr);
    assert.ok(r.stderr.includes("Usage: lazuli doctor [--json]"), r.stderr);
  }
});

test("lazuli doctor --json with no install in the home folder exits 1 and writes nothing", async () => {
  const s = await scratch();
  try {
    const home = path.join(s.dir, "home");
    await mkdir(home);
    const env = { ...process.env, HOME: home, USERPROFILE: home, LAZULI_HOME: path.join(home, ".lazuli") };
    const r = spawnSync(process.execPath, [bin, "doctor", "--json"], { cwd: s.cwd, env, encoding: "utf8", timeout: 90000 });
    assert.equal(r.status, 1, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, false);
    assert.deepEqual(out.checks.map((c) => c.name), ["node", "playwright-core", "browser", "install", "LAZULI.md"]);
    assert.equal(out.checks.find((c) => c.name === "install").ok, false);
    assert.deepEqual(await readdir(s.cwd), []);
    // Chrome may keep data of its own under the home folder it is given; doctor writes no install there.
    assert.ok(!(await readdir(home)).includes(".claude"), (await readdir(home)).join(", "));
  } finally {
    await rm(s.dir, { recursive: true, force: true });
  }
});

const ok22 = (s) => ({ cwd: s.cwd, kitRoot, target: s.target, installsFile: s.installsFile, pluginsFile: s.pluginsFile, nodeVersion: "22.1.0", launch: fakeLaunch(`"${CHROME}"`) });

test("install records its target once in installs.json, updated in place", async () => {
  const s = await scratch();
  try {
    const target = path.join(s.dir, "somewhere", "skills");
    const file = path.join(process.env.LAZULI_HOME, "installs.json");
    const before = await readFile(file, "utf8").then(JSON.parse, () => []);
    await install({ target });
    await install({ target });
    const entries = JSON.parse(await readFile(file, "utf8"));
    const mine = entries.filter((e) => e.target === target);
    assert.equal(mine.length, 1, JSON.stringify(entries));
    assert.equal(entries.length, before.length + 1);
    assert.deepEqual(Object.keys(mine[0]), ["target", "agentsDir", "kit", "at"]);
    assert.equal(mine[0].agentsDir, path.join(s.dir, "somewhere", "agents"));
    assert.equal(mine[0].kit.toLowerCase(), path.resolve(kitRoot).toLowerCase());
    assert.ok(!Number.isNaN(Date.parse(mine[0].at)), mine[0].at);
  } finally {
    await rm(s.dir, { recursive: true, force: true });
  }
});

test("doctor finds an install made with --target through the install record", async () => {
  const s = await scratch();
  try {
    const target = path.join(s.dir, "elsewhere");
    const env = { ...process.env, LAZULI_HOME: path.dirname(s.installsFile) };
    const r0 = spawnSync(process.execPath, [bin, "install", "--target", target], { encoding: "utf8", env, timeout: 90000 });
    assert.equal(r0.status, 0, r0.stderr);
    const r = await doctor(ok22(s));
    const found = byName(r, "install");
    assert.equal(found.ok, true);
    const agentsDir = path.join(target, "lazuli", "agents");
    assert.equal(found.detail, `Installed for Claude Code: ${(await listSkills(kitRoot)).length} skills in ${target}, ${(await listAgents(kitRoot)).length} agents in ${agentsDir} (found in ${s.installsFile}, recorded by lazuli install)`);
    assert.deepEqual(found.found, { how: "recorded", target, agentsDir });
    assert.equal(r.ok, true);
  } finally {
    await rm(s.dir, { recursive: true, force: true });
  }
});

test("doctor finds a plugin install listed in Claude Code's installed_plugins.json", async () => {
  const s = await scratch();
  try {
    const fixture = await readFile(fileURLToPath(new URL("./fixtures/doctor/installed_plugins.json", import.meta.url)), "utf8");
    await mkdir(path.dirname(s.pluginsFile), { recursive: true });
    await writeFile(s.pluginsFile, fixture.replace("{{KIT_ROOT}}", JSON.stringify(path.resolve(kitRoot)).slice(1, -1)));
    const r = await doctor(ok22(s));
    const found = byName(r, "install");
    assert.equal(found.ok, true);
    assert.equal(found.detail, `Installed for Claude Code as a plugin: ${(await listSkills(kitRoot)).length} skills and ${(await listAgents(kitRoot)).length} agents in ${path.resolve(kitRoot)} (listed by Claude Code in ${s.pluginsFile})`);
    assert.deepEqual(found.found, { how: "plugin", target: path.resolve(kitRoot) });
    // The same file without this kit: not listed, and nothing is guessed.
    await writeFile(s.pluginsFile, fixture.replace("{{KIT_ROOT}}", JSON.stringify(path.join(s.dir, "another-kit")).slice(1, -1)));
    const r2 = await doctor(ok22(s));
    assert.equal(byName(r2, "install").ok, false);
    assert.ok(byName(r2, "install").detail.endsWith(`; the kit is not listed as a plugin in ${s.pluginsFile}`), byName(r2, "install").detail);
  } finally {
    await rm(s.dir, { recursive: true, force: true });
  }
});

test("doctor with nothing recorded, nothing in the default folder and no plugin list: not installed, with the fix", async () => {
  const s = await scratch();
  try {
    const r = await doctor(ok22(s));
    const found = byName(r, "install");
    const skills = (await listSkills(kitRoot)).length;
    const agents = (await listAgents(kitRoot)).length;
    assert.equal(found.ok, false);
    assert.equal(found.detail, `Not installed for Claude Code: no install recorded in ${s.installsFile}; ${skills} of ${skills} skills missing in ${s.target}; ${agents} of ${agents} agents missing in ${s.agents}; Claude Code's plugin list ${s.pluginsFile} could not be read`);
    assert.equal(found.fix, "Run lazuli install (it copies the skills to ~/.claude/skills and the agents to ~/.claude/agents).");
    assert.equal(found.found, undefined);
    // A record naming a folder whose skills are gone is reported, not taken as an install.
    await mkdir(path.dirname(s.installsFile), { recursive: true });
    const gone = path.join(s.dir, "gone");
    const goneAgents = path.join(gone, "lazuli", "agents");
    await writeFile(s.installsFile, JSON.stringify([{ target: gone, agentsDir: goneAgents, kit: kitRoot, at: "2026-11-30T10:00:00.000Z" }]));
    const r2 = byName(await doctor(ok22(s)), "install");
    assert.equal(r2.ok, false);
    assert.ok(r2.detail.startsWith(`Not installed for Claude Code: recorded in ${s.installsFile}: ${skills} of ${skills} skills missing in ${gone}, ${agents} of ${agents} agents missing in ${goneAgents}; ${skills} of ${skills} skills missing in ${s.target}; `), r2.detail);
    assert.equal(r2.fix, `Run lazuli install (it copies the skills to ~/.claude/skills and the agents to ~/.claude/agents). For the install recorded in ${gone}, run lazuli install --target ${gone}.`);
    await writeFile(s.installsFile, JSON.stringify([{ target: 1 }, { folder: gone }]));
    const dropped = byName(await doctor(ok22(s)), "install");
    assert.ok(dropped.detail.startsWith(`Not installed for Claude Code: the install record ${s.installsFile} holds no readable entry; `), dropped.detail);
    await writeFile(s.installsFile, "{ not json");
    const r3 = byName(await doctor(ok22(s)), "install");
    assert.ok(r3.detail.startsWith(`Not installed for Claude Code: the install record ${s.installsFile} could not be read; ${skills} of ${skills} skills missing in ${s.target}; `), r3.detail);
  } finally {
    await rm(s.dir, { recursive: true, force: true });
  }
});

// A copy of the kit whose node_modules holds every package but playwright-core, each a junction to the real one.
// Each link is removed alone (rmdir for a Windows junction, unlink for a POSIX symlink; never a recursive delete
// through it) before the copy is.
test("lazuli doctor and lazuli --help run without playwright-core; doctor names it missing with its fix", async () => {
  const s = await scratch();
  const kit = path.join(s.dir, "kit");
  const links = [];
  try {
    for (const d of ["bin", "src", "skills", "agents"]) await cp(path.join(kitRoot, d), path.join(kit, d), { recursive: true });
    await cp(path.join(kitRoot, "package.json"), path.join(kit, "package.json"));
    await mkdir(path.join(kit, "node_modules"));
    for (const e of await readdir(path.join(kitRoot, "node_modules"))) {
      if (e === "playwright-core" || e.startsWith(".")) continue;
      const link = path.join(kit, "node_modules", e);
      await symlink(path.join(kitRoot, "node_modules", e), link, "junction");
      links.push(link);
    }
    const home = path.join(s.dir, "home");
    await mkdir(home, { recursive: true });
    const env = { ...process.env, HOME: home, USERPROFILE: home, LAZULI_HOME: path.join(home, ".lazuli") };
    const kitBin = path.join(kit, "bin", "lazuli.mjs");
    const r = spawnSync(process.execPath, [kitBin, "doctor"], { cwd: s.cwd, env, encoding: "utf8", timeout: 90000 });
    assert.equal(r.status, 1, r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/);
    assert.equal(lines[0], "Lazuli doctor");
    assert.ok(lines[1].startsWith(`  ok       Node ${process.versions.node} (the kit needs `), r.stdout);
    assert.ok(lines[2].startsWith("  missing  playwright-core does not load: "), r.stdout);
    assert.equal(lines[3], "           Fix: Install the kit again: npm i -g @uselazuli/cli (from a checkout: npm ci).");
    assert.equal(lines[4], "  missing  Chrome or Edge was not looked for: playwright-core does not load");
    assert.equal(lines[5], "           Fix: Fix playwright-core first (see above).");
    assert.ok(lines[6].startsWith("  missing  Not installed for Claude Code: "), r.stdout);
    assert.ok(lines[8].startsWith("  info     No LAZULI.md in "), r.stdout);
    assert.equal(lines.at(-1), "3 required items are missing; fix them and run lazuli doctor again.");
    const help = spawnSync(process.execPath, [kitBin, "--help"], { env, encoding: "utf8", timeout: 90000 });
    assert.equal(help.status, 0, help.stderr);
    assert.ok(help.stdout.startsWith("Usage: lazuli <command>\n"), help.stdout);
  } finally {
    for (const link of links) await (process.platform === "win32" ? rmdir(link) : unlink(link)).catch(() => {});
    const left = [];
    for (const link of links) if (await lstat(link).then(() => true, () => false)) left.push(link);
    if (left.length === 0) await rm(s.dir, { recursive: true, force: true });
  }
});

test("an install record that cannot be written leaves a working install and one line that says so", async () => {
  const s = await scratch();
  const saved = process.env.LAZULI_HOME;
  try {
    // LAZULI_HOME names a file, so the record folder cannot be made.
    const notAFolder = path.join(s.dir, "home-file");
    await writeFile(notAFolder, "x");
    process.env.LAZULI_HOME = notAFolder;
    const target = path.join(s.dir, "t1");
    const done = await install({ target });
    assert.ok(done.length > 5);
    assert.ok((await readdir(target)).includes("lazuli"));
    assert.ok(done.recordNote.startsWith(`The install record ${path.join(notAFolder, "installs.json")} could not be written (`), done.recordNote);
    assert.ok(done.recordNote.endsWith(`), so lazuli doctor will not see this install in ${target} unless it is the default folder.`), done.recordNote);
    const r = spawnSync(process.execPath, [bin, "install", "--target", path.join(s.dir, "t2")], { encoding: "utf8", env: { ...process.env }, timeout: 90000 });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.startsWith("Installed (existing lazuli* copies in the target were replaced):"), r.stdout);
    assert.ok(r.stderr.includes(`The install record ${path.join(notAFolder, "installs.json")} could not be written (`), r.stderr);
    assert.ok(r.stderr.includes(`so lazuli doctor will not see this install in ${path.join(s.dir, "t2")} unless it is the default folder.`), r.stderr);
    // A rename that fails (installs.json is a folder) leaves no temp file behind.
    const home = path.join(s.dir, "home-rename");
    await mkdir(path.join(home, "installs.json"), { recursive: true });
    process.env.LAZULI_HOME = home;
    const done2 = await install({ target: path.join(s.dir, "t3") });
    assert.ok(done2.recordNote, "a note");
    assert.deepEqual(await readdir(home), ["installs.json"]);
  } finally {
    process.env.LAZULI_HOME = saved;
    await rm(s.dir, { recursive: true, force: true });
  }
});

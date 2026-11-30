import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { doctor, executableOf, formatDoctor, meetsEngine } from "../src/commands/doctor.mjs";
import { listAgents, listSkills } from "../src/commands/install.mjs";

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
  return { dir, target, cwd, agents: path.join(dir, "home", ".claude", "agents") };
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
    const r = await doctor({ cwd: s.cwd, kitRoot, target: s.target, nodeVersion: "22.1.0", launch: fakeLaunch(`"${CHROME}" --headless`) });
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
    assert.equal(byName(r, "install").detail, `Installed for Claude Code: ${skills} skills in ${s.target}, ${agents} agents in ${s.agents}`);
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
    assert.equal(install.detail, `Not installed for Claude Code: ${(await listSkills(kitRoot)).length} of ${(await listSkills(kitRoot)).length} skills missing in ${s.target}; ${(await listAgents(kitRoot)).length} of ${(await listAgents(kitRoot)).length} agents missing in ${s.agents}`);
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
    const r = await doctor({ cwd: s.cwd, kitRoot, target: s.target, nodeVersion: "22.1.0", launch: noLaunch });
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
    const env = { ...process.env, HOME: home, USERPROFILE: home };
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

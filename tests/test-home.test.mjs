// install writes its record under LAZULI_HOME, else under ~/.lazuli. A test file that runs install, by import or
// on the command line, sets LAZULI_HOME to a temporary folder first, so no test writes in the real home folder.
import "./helpers/home.mjs";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = fileURLToPath(new URL(".", import.meta.url));
const RUNS_INSTALL = [/"\.\.\/src\/commands\/install\.mjs"/,/\[bin, "install"/];
const SETS_HOME = /process\.env\.LAZULI_HOME = await mkdtemp\(/;

test("every test file that runs install sets LAZULI_HOME to a temporary folder", async () => {
  const files = (await readdir(TESTS)).filter((f) => f.endsWith(".test.mjs") && f !== "test-home.test.mjs");
  const runners = [];
  for (const f of files) {
    const text = await readFile(join(TESTS, f), "utf8");
    if (!RUNS_INSTALL.some((re) => re.test(text))) continue;
    runners.push(f);
    assert.ok(SETS_HOME.test(text), `${f} runs install without setting LAZULI_HOME to a temporary folder`);
  }
  assert.ok(runners.length > 0);
});

// check-design, add and suggest-look read the person's history under LAZULI_HOME: a test file that runs one of
// them, by import or on the command line, imports helpers/home.mjs (or sets its own temporary folder).
const RUNS_HISTORY = [/"\.\.\/src\/commands\/(?:check-design|add|suggest-look)\.mjs"/, /\[bin, "(?:check-design|add|suggest-look)"/, /run\("(?:check-design|add|suggest-look)"/];
const USES_HELPER = /^import "\.\/helpers\/home\.mjs";$/m;

test("every test file that runs check-design, add or suggest-look points LAZULI_HOME at a temporary folder", async () => {
  const files = (await readdir(TESTS)).filter((f) => f.endsWith(".test.mjs") && f !== "test-home.test.mjs");
  const runners = [];
  for (const f of files) {
    const text = await readFile(join(TESTS, f), "utf8");
    if (!RUNS_HISTORY.some((re) => re.test(text))) continue;
    runners.push(f);
    assert.ok(USES_HELPER.test(text) || SETS_HOME.test(text), `${f} runs check-design, add or suggest-look without importing helpers/home.mjs`);
  }
  assert.ok(runners.includes("elements-check.test.mjs") && runners.includes("cli.test.mjs"), runners.join(", "));
});

// A child process inherits LAZULI_HOME from the test process, so every test file that starts one (the CLI, a
// script, a git or node run) imports helpers/home.mjs or sets its own temporary folder: no spawned command can
// fall back to the real home folder.
const STARTS_CHILD = /(?<![.\w])(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|fork)\(/;

test("every test file that starts a child process points LAZULI_HOME at a temporary folder", async () => {
  const files = (await readdir(TESTS)).filter((f) => f.endsWith(".test.mjs"));
  const starters = [];
  for (const f of files) {
    const text = await readFile(join(TESTS, f), "utf8");
    if (!STARTS_CHILD.test(text)) continue;
    starters.push(f);
    assert.ok(USES_HELPER.test(text) || SETS_HOME.test(text), `${f} starts a child process without importing helpers/home.mjs`);
  }
  assert.ok(starters.includes("cli.test.mjs") && starters.includes("test-home.test.mjs"), starters.join(", "));
});

test("the home helper points this process and the children it starts at a temporary folder, never the real home", async () => {
  const home = process.env.LAZULI_HOME;
  const real = path.join(os.homedir(), ".lazuli");
  assert.ok(home && path.resolve(home).toLowerCase().startsWith(path.resolve(os.tmpdir()).toLowerCase()), home);
  assert.notEqual(path.resolve(home).toLowerCase(), path.resolve(real).toLowerCase());
  const child = spawnSync(process.execPath, [fileURLToPath(new URL("./fixtures/print-home.mjs", import.meta.url))], { encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout.trim(), home);
});

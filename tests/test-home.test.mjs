// install writes its record under LAZULI_HOME, else under ~/.lazuli. A test file that runs install, by import or
// on the command line, sets LAZULI_HOME to a temporary folder first, so no test writes in the real home folder.
import { test } from "node:test";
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

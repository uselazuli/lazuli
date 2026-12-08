import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkLicenses } from "../src/commands/check-licenses.mjs";
import { recordLibrary } from "../src/commands/record-log.mjs";

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const fixture = fileURLToPath(new URL("./fixtures/licenses", import.meta.url));
const KIT_POLICY = fileURLToPath(new URL("../policy/licenses.yaml", import.meta.url));
const COMMONS = "The Commons Clause removes the right to sell the library: to charge for a product or service, hosting or support included, whose value comes entirely or substantially from the library. Read its terms before shipping.";
const cli = (args, cwd) => spawnSync(process.execPath, [bin, ...args], { encoding: "utf8", cwd });
const lines = (s) => s.replace(/\r\n/g, "\n").trimEnd().split("\n");

const EXPECTED = [
  `License policy: ${KIT_POLICY}`,
  "allowed  plain-mit  MIT  LAZULI.md says Apache-2.0, the installed package says MIT",
  "allowed  @scope/name  ISC",
  "blocked  agpl-lib  AGPL-3.0-only",
  "allowed  either-lib  (MIT OR GPL-3.0-only)",
  "blocked  both-lib  MIT AND AGPL-3.0-only",
  "allowed  missing-lib  MIT  not installed",
  "unknown  missing-unlogged  (none)  not installed",
  "allowed  object-lib  BSD-3-Clause",
  "allowed  array-lib  MIT OR GPL-3.0-only",
  "allowed  apache-tool  Apache-2.0",
  `warned  clause-lib  MIT + Commons Clause  ${COMMONS}`,
  "unknown  no-license  (none)",
  "allowed  Registry Dialog  MIT  read from LAZULI.md",
  "13 packages: 8 allowed, 1 warned, 2 blocked, 2 unknown, 0 unblocked.",
];

// A temp copy of the fixture project, removed afterwards.
async function withCopy(fn) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli licenses "));
  try {
    await fs.cp(fixture, cwd, { recursive: true });
    await fn(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("check-licenses prints one exact line per package and exits 1 with a blocked package", () => {
  const r = cli(["check-licenses"], fixture);
  assert.equal(r.status, 1, r.stderr);
  assert.deepEqual(lines(r.stdout), EXPECTED);
  assert.equal(r.stderr, "");
});

test("a scoped package is read from node_modules/@scope/name, a missing one is not installed, OR allows and AND blocks", async () => {
  const r = await checkLicenses({ cwd: fixture });
  const by = (n) => r.packages.find((p) => p.name === n);
  assert.deepEqual(by("@scope/name"), { name: "@scope/name", declared: "dependencies", installed: true, license: "ISC", logged: null, class: "allowed", message: null, unblocked: false, reason: null, disagrees: false, problem: null });
  assert.deepEqual(by("missing-lib"), { name: "missing-lib", declared: "dependencies", installed: false, license: "MIT", logged: "MIT", class: "allowed", message: null, unblocked: false, reason: null, disagrees: false, problem: null });
  assert.deepEqual(by("missing-unlogged"), { name: "missing-unlogged", declared: "dependencies", installed: false, license: "", logged: null, class: "unknown", message: null, unblocked: false, reason: null, disagrees: false, problem: null });
  assert.equal(by("either-lib").class, "allowed");
  assert.equal(by("both-lib").class, "blocked");
  assert.equal(by("array-lib").class, "allowed");
  assert.equal(by("object-lib").license, "BSD-3-Clause");
  assert.equal(by("no-license").declared, "devDependencies");
  assert.equal(r.exit, 1);
});

test("a removed or proposed Libraries entry that is not in package.json is not checked", async () => {
  const r = await checkLicenses({ cwd: fixture });
  assert.ok(!r.packages.some((p) => p.name === "Old Menu" || p.name === "Idea Tabs"));
  const reg = r.packages.find((p) => p.name === "Registry Dialog");
  assert.deepEqual(reg, { name: "Registry Dialog", declared: null, installed: false, license: "MIT", logged: "MIT", class: "allowed", message: null, unblocked: false, reason: null, disagrees: false, problem: null });
});

test("the disagreement between LAZULI.md and the installed package is reported, and the installed license is judged", async () => {
  const r = await checkLicenses({ cwd: fixture });
  const p = r.packages.find((x) => x.name === "plain-mit");
  assert.equal(p.disagrees, true);
  assert.equal(p.license, "MIT");
  assert.equal(p.logged, "Apache-2.0");
});

test("unblocking one blocked package keeps exit 1; unblocking every blocked and unknown one gives exit 0", async () => {
  await withCopy(async (cwd) => {
    const reason = "the client accepts it for the internal tool, 2026-12-01";
    await recordLibrary({ cwd, name: "agpl-lib", source: "https://example.com/agpl-lib", license: "AGPL-3.0-only", use: "reports", status: "unblocked", reason });
    let r = cli(["check-licenses"], cwd);
    assert.equal(r.status, 1, r.stdout);
    assert.ok(lines(r.stdout).includes(`blocked  agpl-lib  AGPL-3.0-only  unblocked: ${reason}`), r.stdout);
    assert.equal(lines(r.stdout).at(-1), "13 packages: 8 allowed, 1 warned, 2 blocked, 2 unknown, 1 unblocked.");
    await recordLibrary({ cwd, name: "both-lib", source: "https://example.com/both-lib", license: "MIT AND AGPL-3.0-only", use: "charts", status: "unblocked", reason });
    await recordLibrary({ cwd, name: "missing-unlogged", source: "https://example.com/missing-unlogged", license: "custom terms", use: "icons", status: "unblocked", reason });
    await recordLibrary({ cwd, name: "no-license", source: "https://example.com/no-license", license: "custom terms", use: "build", status: "unblocked", reason });
    r = cli(["check-licenses"], cwd);
    assert.equal(r.status, 0, r.stdout);
    assert.ok(lines(r.stdout).includes(`unknown  no-license  (none)  LAZULI.md says custom terms, the installed package says (none)  unblocked: ${reason}`), r.stdout);
    assert.ok(lines(r.stdout).includes(`unknown  missing-unlogged  custom terms  not installed  unblocked: ${reason}`), r.stdout);
    assert.equal(lines(r.stdout).at(-1), "13 packages: 8 allowed, 1 warned, 2 blocked, 2 unknown, 4 unblocked.");
  });
});

test("--json prints the policy file, every package and the exit", () => {
  const r = cli(["check-licenses", "--json"], fixture);
  assert.equal(r.status, 1);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(j), ["policyFile", "packages", "exit"]);
  assert.equal(j.policyFile, KIT_POLICY);
  assert.equal(j.exit, 1);
  assert.equal(j.packages.length, 13);
  for (const p of j.packages) {
    assert.deepEqual(Object.keys(p), ["name", "declared", "installed", "license", "logged", "class", "message", "unblocked", "reason", "disagrees", "problem"]);
  }
  assert.deepEqual(j.packages.find((p) => p.name === "clause-lib"), { name: "clause-lib", declared: "devDependencies", installed: true, license: "MIT + Commons Clause", logged: null, class: "warned", message: COMMONS, unblocked: false, reason: null, disagrees: false, problem: null });
});

test("a project policy file is used and named", async () => {
  await withCopy(async (cwd) => {
    const file = path.join(cwd, ".lazuli", "policy", "licenses.yaml");
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, "allow:\n  ids: [MIT, ISC, Apache-2.0, BSD-3-Clause, AGPL-3.0-only, GPL-3.0-only]\nblock:\n  unknown: true\n");
    const r = await checkLicenses({ cwd });
    assert.equal(r.policyFile, file);
    assert.equal(r.packages.find((p) => p.name === "agpl-lib").class, "allowed");
    assert.equal(r.packages.find((p) => p.name === "both-lib").class, "allowed");
    assert.equal(r.packages.find((p) => p.name === "clause-lib").class, "unknown");
  });
});

test("a project with nothing blocked exits 0 and counts", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli licenses "));
  try {
    await fs.writeFile(path.join(cwd, "package.json"), JSON.stringify({ name: "p", dependencies: { a: "1" } }));
    await fs.mkdir(path.join(cwd, "node_modules", "a"), { recursive: true });
    await fs.writeFile(path.join(cwd, "node_modules", "a", "package.json"), JSON.stringify({ name: "a", license: "MIT" }));
    const r = cli(["check-licenses"], cwd);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r.stdout).slice(1), ["allowed  a  MIT", "1 package: 1 allowed, 0 warned, 0 blocked, 0 unknown, 0 unblocked."]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a dependency name that leaves node_modules is never read", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli licenses "));
  try {
    await fs.writeFile(path.join(cwd, "package.json"), JSON.stringify({ name: "p", dependencies: { "../outside": "1" } }));
    await fs.mkdir(path.join(cwd, "outside"), { recursive: true });
    await fs.writeFile(path.join(cwd, "outside", "package.json"), JSON.stringify({ name: "outside", license: "MIT" }));
    const r = await checkLicenses({ cwd });
    assert.deepEqual(r.packages[0], { name: "../outside", declared: "dependencies", installed: false, license: "", logged: null, class: "unknown", message: null, unblocked: false, reason: null, disagrees: false, problem: null });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("bad usage, an invalid package.json and a folder with neither file exit 2", async () => {
  for (const args of [["check-licenses", "--nope"], ["check-licenses", "extra"]]) {
    const r = cli(args, fixture);
    assert.equal(r.status, 2, args.join(" "));
    assert.ok(r.stderr.includes("Usage: lazuli check-licenses [--json]"), r.stderr);
  }
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli licenses "));
  try {
    let r = cli(["check-licenses"], cwd);
    assert.equal(r.status, 2);
    assert.equal(r.stderr.trim(), "No package.json and no LAZULI.md here, so there is nothing to check. Run it in the project folder.");
    await fs.writeFile(path.join(cwd, "package.json"), "{ not json");
    r = cli(["check-licenses"], cwd);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^package\.json is not valid JSON: /);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("--help prints the usage", () => {
  const r = cli(["check-licenses", "--help"], fixture);
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), "Usage: lazuli check-licenses [--json]");
});

test("an unblock counts only for the license it was given for", async () => {
  await withCopy(async (cwd) => {
    const reason = "the client accepts the custom terms, 2026-12-01";
    for (const name of ["agpl-lib", "both-lib", "missing-unlogged"]) {
      await recordLibrary({ cwd, name, source: "https://example.com/x", license: name === "missing-unlogged" ? "custom terms" : name === "agpl-lib" ? "AGPL-3.0-only" : "MIT AND AGPL-3.0-only", use: "x", status: "unblocked", reason });
    }
    await recordLibrary({ cwd, name: "no-license", source: "https://example.com/no-license", license: "custom terms", use: "build", status: "unblocked", reason });
    assert.equal(cli(["check-licenses"], cwd).status, 0);
    await fs.writeFile(path.join(cwd, "node_modules", "no-license", "package.json"), JSON.stringify({ name: "no-license", license: "AGPL-3.0-only" }));
    const r = cli(["check-licenses"], cwd);
    assert.equal(r.status, 1, r.stdout);
    assert.ok(lines(r.stdout).includes("blocked  no-license  AGPL-3.0-only  LAZULI.md says custom terms, the installed package says AGPL-3.0-only  the unblock was given for custom terms, not for AGPL-3.0-only"), r.stdout);
    const j = await checkLicenses({ cwd });
    const p = j.packages.find((x) => x.name === "no-license");
    assert.equal(p.unblocked, false);
    assert.equal(p.reason, reason);
  });
});

test("the same licenses in another order agree", async () => {
  await withCopy(async (cwd) => {
    await fs.writeFile(path.join(cwd, "node_modules", "either-lib", "package.json"), JSON.stringify({ name: "either-lib", license: "(GPL-3.0-only OR MIT)" }));
    await recordLibrary({ cwd, name: "either-lib", source: "https://example.com/either", license: "MIT OR GPL-3.0-only", use: "x", status: "approved" });
    await fs.writeFile(path.join(cwd, "node_modules", "array-lib", "package.json"), JSON.stringify({ name: "array-lib", license: "Apache-2.0 OR MIT" }));
    await recordLibrary({ cwd, name: "array-lib", source: "https://example.com/array", license: "MIT OR Apache-2.0", use: "x", status: "approved" });
    const r = await checkLicenses({ cwd });
    assert.equal(r.packages.find((p) => p.name === "either-lib").disagrees, false);
    assert.equal(r.packages.find((p) => p.name === "array-lib").disagrees, false);
    await recordLibrary({ cwd, name: "array-lib", source: "https://example.com/array", license: "MIT AND Apache-2.0", use: "x", status: "approved" });
    assert.equal((await checkLicenses({ cwd })).packages.find((p) => p.name === "array-lib").disagrees, true);
  });
});

test("a package.json that is not valid JSON or cannot be read is installed, unknown and named", async () => {
  await withCopy(async (cwd) => {
    await fs.writeFile(path.join(cwd, "node_modules", "apache-tool", "package.json"), "{ not json");
    const dir = path.join(cwd, "node_modules", "object-lib", "package.json");
    await fs.rm(dir);
    await fs.mkdir(dir);
    const r = cli(["check-licenses"], cwd);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(lines(r.stdout).includes("unknown  apache-tool  (none)  package.json is not valid JSON"), r.stdout);
    assert.ok(lines(r.stdout).includes("unknown  object-lib  (none)  package.json could not be read"), r.stdout);
    const j = await checkLicenses({ cwd });
    assert.deepEqual(j.packages.find((p) => p.name === "object-lib"), { name: "object-lib", declared: "dependencies", installed: true, license: "", logged: null, class: "unknown", message: null, unblocked: false, reason: null, disagrees: false, problem: "package.json could not be read" });
  });
});

test("--json keeps the person's reason of an unblocked package", async () => {
  await withCopy(async (cwd) => {
    await recordLibrary({ cwd, name: "agpl-lib", source: "https://example.com/agpl-lib", license: "AGPL-3.0-only", use: "reports", status: "unblocked", reason: "allowed for the intranet, 2026-12-01" });
    const j = JSON.parse(cli(["check-licenses", "--json"], cwd).stdout);
    const p = j.packages.find((x) => x.name === "agpl-lib");
    assert.equal(p.unblocked, true);
    assert.equal(p.reason, "allowed for the intranet, 2026-12-01");
  });
});

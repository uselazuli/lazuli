// The smoke reads its real sites from an untracked local config. Temp files only, no network.
import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../scripts/smoke-real-sites.mjs", import.meta.url));
const SETUP = "No smoke sites configured. Copy scripts/smoke.example.json to .local/smoke.json and list real sites you may load read-only.";

const VALID = {
  sites: [
    { label: "test site A", url: "https://a.example.com/" },
    { label: "test site B", url: "https://b.example.com/" },
  ],
  screens: ["https://b.example.com/", "https://b.example.com/two", "https://b.example.com/three"],
  task: { url: "https://a.example.com/", audience: "Adults on a phone between other tasks." },
};

async function tempConfig(value) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-smoke-config-"));
  const file = path.join(dir, "smoke.json");
  await fs.writeFile(file, typeof value === "string" ? value : JSON.stringify(value));
  return file;
}

async function loadError(loadSmokeConfig, file) {
  try {
    await loadSmokeConfig(file);
  } catch (err) {
    return err;
  }
  assert.fail("the config loaded");
}

test("a missing config gives the setup message", async () => {
  const { loadSmokeConfig, SmokeConfigError } = await import("../scripts/smoke-real-sites.mjs");
  const err = await loadError(loadSmokeConfig, path.join(os.tmpdir(), "lazuli-no-such-dir", "smoke.json"));
  assert.ok(err instanceof SmokeConfigError);
  assert.equal(err.code, "SMOKE_CONFIG");
  assert.equal(err.message, SETUP);
});

test("a valid config loads with its labels", async () => {
  const { loadSmokeConfig } = await import("../scripts/smoke-real-sites.mjs");
  const config = await loadSmokeConfig(await tempConfig(VALID));
  assert.deepEqual(config.sites.map((s) => s.label), ["test site A", "test site B"]);
  assert.deepEqual(config.screens, VALID.screens);
  assert.deepEqual(config.task, VALID.task);
});

test("an http site is refused", async () => {
  const { loadSmokeConfig } = await import("../scripts/smoke-real-sites.mjs");
  const bad = { ...VALID, sites: [VALID.sites[0], { label: "test site B", url: "http://b.example.com/" }] };
  const err = await loadError(loadSmokeConfig, await tempConfig(bad));
  assert.equal(err.code, "SMOKE_CONFIG");
  assert.equal(err.message, "http://b.example.com/: smoke sites must be https URLs");
});

test("an empty or malformed sites list is refused", async () => {
  const { loadSmokeConfig } = await import("../scripts/smoke-real-sites.mjs");
  for (const sites of [[], [{ url: "https://a.example.com/" }], "https://a.example.com/"]) {
    const err = await loadError(loadSmokeConfig, await tempConfig({ ...VALID, sites }));
    assert.equal(err.message, "sites must be a non-empty list of { label, url }", JSON.stringify(sites));
  }
});

test("screens of two origins are refused", async () => {
  const { loadSmokeConfig } = await import("../scripts/smoke-real-sites.mjs");
  for (const screens of [["https://b.example.com/", "https://c.example.com/two"], ["https://b.example.com/"], ["https://b.example.com/", "http://b.example.com/two"]]) {
    const err = await loadError(loadSmokeConfig, await tempConfig({ ...VALID, screens }));
    assert.equal(err.message, "screens must list at least two https pages of one origin", JSON.stringify(screens));
  }
});

test("a task without audience is refused", async () => {
  const { loadSmokeConfig } = await import("../scripts/smoke-real-sites.mjs");
  for (const task of [{ url: "https://a.example.com/" }, { url: "http://a.example.com/", audience: "x" }, null]) {
    const err = await loadError(loadSmokeConfig, await tempConfig({ ...VALID, task }));
    assert.equal(err.message, "task needs an https url and an audience", JSON.stringify(task));
  }
});

test("several problems are listed one per line in one error", async () => {
  const { loadSmokeConfig } = await import("../scripts/smoke-real-sites.mjs");
  const err = await loadError(loadSmokeConfig, await tempConfig({ ...VALID, screens: [], task: {} }));
  assert.equal(err.message, "screens must list at least two https pages of one origin\ntask needs an https url and an audience");
});

test("LAZULI_SMOKE_CONFIG points at another file", async () => {
  const { loadSmokeConfig } = await import("../scripts/smoke-real-sites.mjs");
  const file = await tempConfig({ ...VALID, sites: [{ label: "test site C", url: "https://c.example.com/" }] });
  const before = process.env.LAZULI_SMOKE_CONFIG;
  process.env.LAZULI_SMOKE_CONFIG = file;
  try {
    const config = await loadSmokeConfig();
    assert.deepEqual(config.sites.map((s) => s.label), ["test site C"]);
  } finally {
    if (before === undefined) delete process.env.LAZULI_SMOKE_CONFIG;
    else process.env.LAZULI_SMOKE_CONFIG = before;
  }
});

test("importing the smoke module reads no config", async () => {
  const missing = path.join(os.tmpdir(), "lazuli-no-such-dir", "smoke.json");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(new URL("../scripts/smoke-real-sites.mjs", import.meta.url).href)}); console.log("imported");`], {
    env: { ...process.env, LAZULI_SMOKE_CONFIG: missing },
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "imported");
});

test("running the smoke with no config exits 2 with the setup message", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-smoke-cwd-"));
  const r = spawnSync(process.execPath, [SCRIPT], {
    cwd,
    env: { ...process.env, LAZULI_SMOKE_CONFIG: path.join(cwd, "missing", "smoke.json") },
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(r.status, 2, `${r.stdout}${r.stderr}`);
  assert.equal(r.stderr.trim(), SETUP);
});

test("the example config loads and names no real site", async () => {
  const { loadSmokeConfig } = await import("../scripts/smoke-real-sites.mjs");
  const file = fileURLToPath(new URL("../scripts/smoke.example.json", import.meta.url));
  const config = await loadSmokeConfig(file);
  assert.deepEqual(config.sites.map((s) => s.label), ["test site A", "test site B"]);
  for (const url of [...config.sites.map((s) => s.url), ...config.screens, config.task.url]) assert.equal(new URL(url).host, "www.example.com", url);
});

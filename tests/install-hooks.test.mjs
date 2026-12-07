import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { installHooks } from "../src/commands/install-hooks.mjs";

const EXEC = path.join("C:", "Program Files", "nodejs", "node.exe");
const BIN = path.join("C:", "kit dir", "bin", "lazuli.mjs");

async function withDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli install hooks "));
  try {
    await fn(dir, path.join(dir, ".claude", "settings.local.json"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const read = async (file) => JSON.parse(await fs.readFile(file, "utf8"));
const opts = (projectDir, extra = {}) => ({ projectDir, execPath: EXEC, bin: BIN, ...extra });

const OTHER_POST = { matcher: "Bash", hooks: [{ type: "command", command: "echo post" }] };
const OTHER_STOP = { hooks: [{ type: "command", command: "node", args: ["other.mjs", "hook", "stop"] }] };
const MIXED = { matcher: "Edit|Write", hooks: [{ type: "command", command: "prettier --write" }] };

test("install into a missing file creates both events", async () => {
  await withDir(async (dir, file) => {
    const r = await installHooks(opts(dir));
    assert.equal(r.file, file);
    assert.equal(r.changed, true);
    const text = await fs.readFile(file, "utf8");
    assert.ok(text.endsWith("}\n"));
    // Written through a temp file and a rename: nothing else is left in the folder.
    assert.deepEqual(await fs.readdir(path.dirname(file)), ["settings.local.json"]);
    assert.ok(text.includes('\n  "hooks": {'));
    assert.deepEqual(JSON.parse(text), {
      hooks: {
        PostToolUse: [{ matcher: "Edit|Write", hooks: [{ type: "command", command: EXEC, args: [BIN, "hook", "post-edit", "--project", dir], timeout: 180 }] }],
        Stop: [{ hooks: [{ type: "command", command: EXEC, args: [BIN, "hook", "stop", "--project", dir], timeout: 30 }] }],
      },
    });
  });
});

test("install keeps other hooks and settings", async () => {
  await withDir(async (dir, file) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const before = { permissions: { allow: ["Bash(ls)"] }, hooks: { PostToolUse: [OTHER_POST, MIXED], Stop: [OTHER_STOP], PreToolUse: [OTHER_POST] } };
    await fs.writeFile(file, JSON.stringify(before));
    await installHooks(opts(dir));
    const after = await read(file);
    assert.deepEqual(after.permissions, before.permissions);
    assert.deepEqual(after.hooks.PreToolUse, before.hooks.PreToolUse);
    assert.deepEqual(after.hooks.PostToolUse.slice(0, 2), [OTHER_POST, MIXED]);
    assert.deepEqual(after.hooks.Stop[0], OTHER_STOP);
    assert.equal(after.hooks.PostToolUse.length, 3);
    assert.equal(after.hooks.Stop.length, 2);
  });
});

test("install twice leaves one Lazuli handler per event", async () => {
  await withDir(async (dir, file) => {
    await installHooks(opts(dir));
    const first = await fs.readFile(file, "utf8");
    const again = await installHooks(opts(dir));
    assert.equal(again.changed, false);
    assert.equal(await fs.readFile(file, "utf8"), first);
    // A new kit path replaces the old handler instead of adding a second one.
    await installHooks(opts(dir, { bin: path.join("D:", "elsewhere", "lazuli.mjs") }));
    const s = await read(file);
    assert.equal(s.hooks.PostToolUse.length, 1);
    assert.equal(s.hooks.Stop.length, 1);
    assert.equal(s.hooks.Stop[0].hooks[0].args[0], path.join("D:", "elsewhere", "lazuli.mjs"));
  });
});

test("remove deletes only Lazuli handlers", async () => {
  await withDir(async (dir, file) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const before = { model: "x", hooks: { PostToolUse: [OTHER_POST], Stop: [OTHER_STOP] } };
    await fs.writeFile(file, JSON.stringify(before));
    await installHooks(opts(dir));
    const r = await installHooks(opts(dir, { remove: true }));
    assert.equal(r.changed, true);
    assert.equal(r.removed, 2);
    assert.deepEqual(await read(file), before);
    // A file that only held the Lazuli hooks keeps no empty hooks object.
    await fs.writeFile(file, "{}");
    await installHooks(opts(dir));
    await installHooks(opts(dir, { remove: true }));
    assert.deepEqual(await read(file), {});
    // Nothing to remove: the file is not touched and a missing file is not created.
    assert.equal((await installHooks(opts(dir, { remove: true }))).changed, false);
    await fs.rm(file);
    assert.equal((await installHooks(opts(dir, { remove: true }))).changed, false);
    await assert.rejects(fs.stat(file), { code: "ENOENT" });
  });
});

test("invalid JSON is left byte-equal and throws SETTINGS_INVALID", async () => {
  await withDir(async (dir, file) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    for (const text of ["{ not json", "[1, 2]", '{"hooks": []}', '{"hooks": {"Stop": {}}}', '{"hooks": {"Stop": [{"hooks": 3}]}}']) {
      await fs.writeFile(file, text);
      for (const remove of [false, true]) {
        await assert.rejects(installHooks(opts(dir, { remove })), { code: "SETTINGS_INVALID" });
        assert.equal(await fs.readFile(file, "utf8"), text);
      }
    }
  });
});

test("a settings file with a byte order mark is read", async () => {
  await withDir(async (dir, file) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, `﻿${JSON.stringify({ model: "x" })}`);
    await installHooks(opts(dir));
    assert.equal((await read(file)).model, "x");
  });
});

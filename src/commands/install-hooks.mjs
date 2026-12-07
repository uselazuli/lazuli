import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileAtomic } from "../project/records.mjs";

const KIT_BIN = fileURLToPath(new URL("../../bin/lazuli.mjs", import.meta.url));

export class SettingsError extends Error {
  constructor(file, why) {
    super(`${file} is not valid JSON; left untouched.${why ? ` (${why})` : ""}`);
    this.name = "SettingsError";
    this.code = "SETTINGS_INVALID";
    this.file = file;
  }
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function isLazuliHandler(h) {
  return isObject(h) && Array.isArray(h.args) && h.args[1] === "hook" && typeof h.args[0] === "string" && h.args[0].endsWith("lazuli.mjs");
}

// The project folder goes in the args: the hook input cwd follows the session, which can move into a subfolder.
function entries(execPath, bin, projectDir) {
  return {
    PostToolUse: { matcher: "Edit|Write", hooks: [{ type: "command", command: execPath, args: [bin, "hook", "post-edit", "--project", projectDir], timeout: 180 }] },
    Stop: { hooks: [{ type: "command", command: execPath, args: [bin, "hook", "stop", "--project", projectDir], timeout: 30 }] },
  };
}

async function readSettings(file) {
  let text;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") {
      return { settings: {}, text: null };
    }
    throw err;
  }
  let settings;
  try {
    settings = JSON.parse(text.replace(/^﻿/, ""));
  } catch (err) {
    throw new SettingsError(file, err?.message);
  }
  if (!isObject(settings)) {
    throw new SettingsError(file, "the file must hold an object");
  }
  if (settings.hooks !== undefined) {
    if (!isObject(settings.hooks)) {
      throw new SettingsError(file, "hooks must be an object");
    }
    for (const [event, groups] of Object.entries(settings.hooks)) {
      if (!Array.isArray(groups) || groups.some((g) => !isObject(g) || (g.hooks !== undefined && !Array.isArray(g.hooks)))) {
        throw new SettingsError(file, `hooks.${event} must be a list of groups with a hooks list`);
      }
    }
  }
  return { settings, text };
}

// Takes the Lazuli handlers out of every event. Only groups and events that this emptied are deleted.
function strip(hooks) {
  let removed = 0;
  for (const event of Object.keys(hooks)) {
    const groups = hooks[event];
    let emptied = false;
    const kept = [];
    for (const g of groups) {
      const own = (g.hooks ?? []).filter(isLazuliHandler).length;
      if (own === 0) {
        kept.push(g);
        continue;
      }
      removed += own;
      const rest = g.hooks.filter((h) => !isLazuliHandler(h));
      if (rest.length > 0) {
        kept.push({ ...g, hooks: rest });
      } else {
        emptied = true;
      }
    }
    if (kept.length === 0 && emptied) {
      delete hooks[event];
    } else {
      hooks[event] = kept;
    }
  }
  return removed;
}

// Adds (or with remove, takes out) the Lazuli hooks in <projectDir>/.claude/settings.local.json. Every other key
// and hook is kept. The file is written only when its content changes.
export async function installHooks({ projectDir = process.cwd(), remove = false, execPath = process.execPath, bin = KIT_BIN } = {}) {
  const file = path.join(path.resolve(projectDir), ".claude", "settings.local.json");
  const { settings, text } = await readSettings(file);
  const before = JSON.stringify(settings);
  const hadHooks = settings.hooks !== undefined;
  const hooks = settings.hooks ?? {};
  const removed = strip(hooks);
  if (!remove) {
    for (const [event, group] of Object.entries(entries(execPath, bin, path.resolve(projectDir)))) {
      hooks[event] = [...(hooks[event] ?? []), group];
    }
  }
  // A hooks object that only the Lazuli handlers filled goes away with them.
  if (Object.keys(hooks).length > 0 || (hadHooks && removed === 0)) {
    settings.hooks = hooks;
  } else {
    delete settings.hooks;
  }
  const changed = JSON.stringify(settings) !== before || (text === null && !remove);
  if (changed) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    // Temp file + rename, so a crash mid-write never leaves a cut settings file.
    await writeFileAtomic(file, `${JSON.stringify(settings, null, 2)}\n`);
  }
  return { file, changed, removed };
}

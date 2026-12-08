#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { startProject } from "../src/commands/start-project.mjs";
import { install, defaultTarget, resolveAgentsTarget } from "../src/commands/install.mjs";
import { COMMANDS, HELPERS, SETUP, availableCommands } from "../src/commands/catalog.mjs";
import { doctor, formatDoctor } from "../src/commands/doctor.mjs";
import { checkLicenses, formatCheckLicenses } from "../src/commands/check-licenses.mjs";
import { formatReport } from "../src/report/format.mjs";
import { parseSizes } from "../src/project/lazuli-md.mjs";

// These modules reach playwright-core when they load, so they are loaded only after doctor and --help have had
// their turn: both run, and doctor says how to fix it, when playwright-core is missing.
let checkDesign, checkHeight, listRules, formatRules, recordBreak, recordDecision, recordLibrary, capture, recordFirstLook, recordReview;
let checkGoals, formatGate, draftMemo, droppedLine, optionLabel, renderOptions, screensNote;
let STRUCTURE_READS, compareDesigns, compareOptions, formatCompare, formatCompareOptions;
let mapPage, measureReference, recordTaskStep, handlePostEdit, handleStop, installHooks, add, formatAdd, listPieces, showCatalog, showRecipe, setHistory, forgetHistory, suggestLook, formatSuggestion;

async function loadCommands() {
  const [cd, lr, rl, cap, ra, cg, dm, ro, cmp, mp, mr, rt, hk, ih, ad, sc, sh, sl] = await Promise.all([
    import("../src/commands/check-design.mjs"),
    import("../src/commands/list-rules.mjs"),
    import("../src/commands/record-log.mjs"),
    import("../src/commands/capture.mjs"),
    import("../src/commands/record-answers.mjs"),
    import("../src/commands/check-goals.mjs"),
    import("../src/commands/draft-memo.mjs"),
    import("../src/commands/render-options.mjs"),
    import("../src/commands/compare-designs.mjs"),
    import("../src/commands/map-page.mjs"),
    import("../src/commands/measure-reference.mjs"),
    import("../src/commands/record-task.mjs"),
    import("../src/commands/hooks.mjs"),
    import("../src/commands/install-hooks.mjs"),
    import("../src/commands/add.mjs"),
    import("../src/commands/show-catalog.mjs"),
    import("../src/commands/set-history.mjs"),
    import("../src/commands/suggest-look.mjs"),
  ]);
  ({ checkDesign, checkHeight } = cd);
  ({ listRules, formatRules } = lr);
  ({ recordBreak, recordDecision, recordLibrary } = rl);
  ({ capture } = cap);
  ({ recordFirstLook, recordReview } = ra);
  ({ checkGoals, formatGate } = cg);
  ({ draftMemo } = dm);
  ({ droppedLine, optionLabel, renderOptions, screensNote } = ro);
  ({ STRUCTURE_READS, compareDesigns, compareOptions, formatCompare, formatCompareOptions } = cmp);
  ({ mapPage } = mp);
  ({ measureReference } = mr);
  ({ recordTaskStep } = rt);
  ({ handlePostEdit, handleStop } = hk);
  ({ installHooks } = ih);
  ({ add, formatAdd, listPieces } = ad);
  ({ showCatalog, showRecipe } = sc);
  ({ setHistory, forgetHistory } = sh);
  ({ suggestLook, formatSuggestion } = sl);
}

// The one place usage text lives: the lines each command prints on bad input and on --help.
const USAGE = {
  "start-project": ["Usage: lazuli start-project [--mode director|delegate]"],
  "check-design": [
    "Usage: lazuli check-design <url-or-path> [<more screens>...] [--site] [--width 1440,390] [--height <px>] [--area color,typography] [--json] [--out <file>]",
    "       lazuli check-design --asset <file-or-url> [--size 1200x630] [--area graphic] [--json] [--out <file>]",
    "--out <file> writes the text report to a .txt name and the JSON otherwise.",
  ],
  capture: [
    "Usage: lazuli capture <url-or-path> [--width 1440,390] [--wait [--no-open] [--timeout <minutes>]]",
    "--wait also shoots the first view at 1440, 768 and 390 in light and dark, opens a page on this computer where the person comments, pins, stars, asks a change and sends, and prints that decision as JSON (exit 3 when none is sent before the timeout, 30 minutes unless --timeout says).",
  ],
  add: ["Usage: lazuli add <element|section> [--form <name> | --layout <name>] [--variant <id>] [--look <preset|axis=value,...>] [--ground <light|dark|tinted|contrast>] [--into <dir>] [--inline] [--map role=name,...] [--force]", "       lazuli add --list [--json]"],
  "show-catalog": ["Usage: lazuli show-catalog [--out <dir>] [--recipe <id>]"],
  "suggest-look": ["Usage: lazuli suggest-look [--seed <n>] [--recipe <id>] [--json]"],
  "set-history": ["Usage: lazuli set-history on|off"],
  "forget-history": ["Usage: lazuli forget-history"],
  "check-licenses": ["Usage: lazuli check-licenses [--json]"],
  "check-goals": ["Usage: lazuli check-goals [<url-or-path>]"],
  "draft-memo": ["Usage: lazuli draft-memo [<url-or-path>] [--out <file>]"],
  "list-rules": ["Usage: lazuli list-rules [--moment create] [--area color,project] [--json]"],
  "render-options": [
    "Usage: lazuli render-options <folder> [--width 1440,390] [--height <px>] [--screens <n>] [--baseline <url-or-path>] [--embed] [--json] [--wait [--no-open] [--timeout <minutes>]]",
    "Also writes index.html in the folder, a page with every option that opens from disk; --embed puts the pictures inside it, so the one file can be sent.",
    "--wait also renders 1440, 768 and 390 in light and dark, opens a page on this computer where the person picks, compares, comments and sends, and prints the decision as JSON (exit 3 when none is sent before the timeout, 30 minutes unless --timeout says).",
  ],
  "compare-designs": ["Usage: lazuli compare-designs <url-or-path> --baseline <url-or-path> [--width 1440,390] [--json]", "       lazuli compare-designs --options <folder> --baseline <url-or-path> [--width 1440] [--height <px>] [--json]"],
  "map-page": ["Usage: lazuli map-page <url-or-path> --piece <name> [--width 390]", "       lazuli map-page --task <id> [<url-or-path>]"],
  "record-task": ["Usage: lazuli record-task --file <json>"],
  "measure-reference": ["Usage: lazuli measure-reference <url-or-file> --name <text> [--kind site|gallery] [--take <list>] [--avoid <list>] [--width 1440,390]"],
  "record-break": ["Usage: lazuli record-break --rule <id>[,<id>...] --piece <name> [--target <path>] [--effect <text>] [--check <text>] --status trying|kept|reverted|superseded"],
  "record-decision": ['Usage: lazuli record-decision --decision <text> --piece <name> [--target <path>] --goal <text> --rule "<id> followed|broken|accepted|none" --measure <text>'],
  "record-library": ["Usage: lazuli record-library --name <text> --source <url> --license <id-or-text> --use <text> --status proposed|approved|unblocked|removed [--reason <text>]"],
  "record-first-look": ["Usage: lazuli record-first-look --file <json>"],
  "record-review": ["Usage: lazuli record-review --file <json>"],
  install: ["Usage: lazuli install [--target <dir>] [--agents-target <dir>]"],
  "install-hooks": ["Usage: lazuli install-hooks [--project <dir>] [--remove]"],
  doctor: ["Usage: lazuli doctor [--json]", "Exits 0 when everything the kit needs is in place, 1 when a required item is missing."],
};

function printUsage(name) {
  for (const line of USAGE[name]) console.error(line);
}

function usage() {
  const cli = availableCommands().filter((c) => c.runs === "cli");
  const agent = availableCommands().filter((c) => c.runs === "agent");
  // Commands, agent procedures and Setup share one column, wide enough for the longest name.
  const cpad = Math.max(...[...cli, ...agent, ...SETUP].map((c) => c.name.length)) + 2;
  const lines = ["Usage: lazuli <command>", "", "Commands (run here):"];
  for (const c of cli) lines.push(`  ${c.name.padEnd(cpad)}${c.summary}`);
  lines.push("", "In your AI agent (type /lazuli <name>):");
  for (const c of agent) lines.push(`  ${c.name.padEnd(cpad)}${c.summary}`);
  const pad = Math.max(...HELPERS.map((h) => h.name.length)) + 2;
  lines.push("", "Agent helpers:");
  for (const h of HELPERS) lines.push(`  ${h.name.padEnd(pad)}${h.summary}`);
  lines.push("", "Setup:");
  for (const s of SETUP) lines.push(`  ${s.name.padEnd(cpad)}${s.summary}`);
  return lines.join("\n");
}

async function readStdin() {
  if (process.stdin.isTTY) return "";
  let text = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

// Hooks always exit 0 (exit 2 would block the agent); every problem becomes a systemMessage. The process exits
// as soon as the output is written, so nothing left open can hold the agent.
async function runHook(event, options = []) {
  let stdout;
  // --project <dir>, written by install-hooks. Missing or without a value, the hook uses the cwd of its input.
  const at = options.indexOf("--project");
  const projectDir = at !== -1 && typeof options[at + 1] === "string" && options[at + 1] !== "" && !options[at + 1].startsWith("--") ? options[at + 1] : undefined;
  try {
    const handlers = { "post-edit": handlePostEdit, stop: handleStop };
    if (!Object.hasOwn(handlers, event)) {
      stdout = JSON.stringify({ systemMessage: `Lazuli has no hook named "${event}"; nothing was checked. Run lazuli install-hooks again.` });
    } else {
      let input;
      try {
        input = JSON.parse((await readStdin()).replace(/^﻿/, ""));
      } catch {
        input = undefined;
      }
      if (input === null || typeof input !== "object" || Array.isArray(input)) {
        stdout = JSON.stringify({ systemMessage: `Lazuli could not read the hook input (not a JSON object), so the ${event} hook checked nothing.` });
      } else {
        stdout = (await handlers[event](input, projectDir ? { projectDir } : {})).stdout;
      }
    }
  } catch (err) {
    const line = String(err?.message ?? err).split(/\r?\n/)[0];
    stdout = JSON.stringify({ systemMessage: `Lazuli ${event} hook failed: ${line}. Nothing was blocked.` });
  }
  process.stdout.write(stdout, () => process.exit(0));
  return new Promise(() => {});
}

async function runInstallHooks(rest) {
  let projectDir;
  let remove = false;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--remove") {
      remove = true;
    } else if (a === "--project" && rest[i + 1] && !rest[i + 1].startsWith("--")) {
      projectDir = rest[++i];
    } else {
      console.error(a === "--project" ? "--project needs a folder." : `Unknown argument ${a}.`);
      printUsage("install-hooks");
      return 2;
    }
  }
  try {
    const r = await installHooks({ ...(projectDir ? { projectDir } : {}), remove });
    if (remove) {
      console.log(r.removed > 0 ? `Removed ${r.removed} Lazuli hook handler${r.removed === 1 ? "" : "s"} from ${r.file}.` : `No Lazuli hooks in ${r.file}; nothing removed.`);
    } else {
      console.log(
        [
          `${r.changed ? "Added" : "Already installed in"} ${r.file}${r.changed ? ":" : "."}`,
          ...(r.changed ? ["  PostToolUse (Edit|Write): lazuli hook post-edit runs check-design after a design file edit.", "  Stop: lazuli hook stop runs the effect gate at the end of a turn."] : []),
          "Remove with: lazuli install-hooks --remove",
        ].join("\n"),
      );
    }
    return 0;
  } catch (err) {
    console.error(err?.code === "SETTINGS_INVALID" ? `${err.file} is not valid JSON; left untouched.` : `Error: ${err?.message ?? err}`);
    return 2;
  }
}

// A --height value: the number, or { error } with the usage message. Never a silent default.
function parseHeight(raw) {
  const height = /^[0-9]+$/.test(raw ?? "") ? Number(raw) : NaN;
  try {
    checkHeight(height);
    return { height };
  } catch (err) {
    return { error: err.message };
  }
}

function parseCheckArgs(args) {
  let target;
  const screens = [];
  let site = false;
  let widths;
  let height;
  let areas;
  let json = false;
  let asset;
  let sizes;
  let copyTo;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--out") {
      const raw = args[++i];
      if (!raw || raw.startsWith("--")) return { error: "--out needs a file path." };
      copyTo = raw;
    } else if (a === "--asset") {
      const raw = args[++i];
      if (!raw || raw.startsWith("--")) {
        return { error: "--asset needs a file path or URL of an SVG, PNG or ICO symbol, or an HTML, PNG, JPG or WebP piece." };
      }
      asset = raw;
    } else if (a === "--size") {
      sizes = parseSizes(args[++i]);
      if (!sizes) return { error: "--size needs sizes such as 1200x630 or 16,32,180." };
    } else if (a === "--json") {
      json = true;
    } else if (a === "--site") {
      site = true;
    } else if (a === "--width") {
      const raw = args[++i];
      const parts = (raw ?? "").split(",");
      if (!raw || parts.some((p) => !/^\d+$/.test(p) || Number(p) < 200 || Number(p) > 4000)) {
        return { error: "--width needs a comma list of pixel widths, for example --width 1440,390." };
      }
      widths = parts.map(Number);
    } else if (a === "--height") {
      const parsed = parseHeight(args[++i]);
      if (parsed.error) return parsed;
      height = parsed.height;
    } else if (a === "--area") {
      const raw = args[++i];
      const parts = (raw ?? "").split(",");
      if (!raw || parts.some((p) => !p)) {
        return { error: "--area needs a comma list of area names, for example --area color,typography." };
      }
      areas = parts;
    } else if (a.startsWith("--")) {
      return { error: `Unknown option ${a}.` };
    } else if (!target) {
      target = a;
    } else {
      screens.push(a);
    }
  }
  if (sizes && asset === undefined) return { error: "--size only applies with --asset." };
  if (asset !== undefined) {
    if (target) return { error: "check-design --asset checks one asset; give no page target with it." };
    if (site || widths) return { error: "--site and --width do not apply to --asset; a piece takes its size from Size: or --size." };
    if (height !== undefined) return { error: "--height does not apply to --asset; a piece takes its size from Size: or --size." };
    return { asset, sizes, areas, json, copyTo };
  }
  if (!target) return { error: "check-design needs a URL or an HTML file path." };
  return { target, screens, site, widths, height, areas, json, copyTo };
}

// --timeout of --wait: minutes above 0, at most the longest wait a Node timer holds (35791 minutes).
const MAX_WAIT_MINUTES = Math.floor((2 ** 31 - 1) / 60000);
function parseTimeout(raw) {
  if (!/^\d+(?:\.\d+)?$/.test(raw ?? "") || Number(raw) <= 0) return { error: "--timeout needs a number of minutes above 0, for example --timeout 30." };
  if (Number(raw) > MAX_WAIT_MINUTES) return { error: `--timeout takes at most ${MAX_WAIT_MINUTES} minutes, the longest wait a Node timer can hold.` };
  return { minutes: Number(raw) };
}

function parseCaptureArgs(args) {
  let target;
  let widths;
  let wait = false;
  let noOpen = false;
  let timeout;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--wait") {
      wait = true;
    } else if (a === "--no-open") {
      noOpen = true;
    } else if (a === "--timeout") {
      const parsed = parseTimeout(args[++i]);
      if (parsed.error) return parsed;
      timeout = parsed.minutes;
    } else if (a === "--width") {
      const raw = args[++i];
      const parts = (raw ?? "").split(",");
      if (!raw || parts.some((p) => !/^\d+$/.test(p) || Number(p) < 200 || Number(p) > 4000)) {
        return { error: "--width needs a comma list of pixel widths, for example --width 1440,390." };
      }
      widths = [...new Set(parts.map(Number))];
    } else if (a.startsWith("--")) {
      return { error: `Unknown option ${a}.` };
    } else if (!target) {
      target = a;
    } else {
      return { error: "capture takes one URL or file path." };
    }
  }
  if (!wait && (noOpen || timeout !== undefined)) return { error: "--no-open and --timeout go with --wait." };
  if (!target) return { error: "capture needs a URL or an HTML file path." };
  return { target, widths, wait, noOpen, timeout };
}

function parseListRulesArgs(args) {
  let moment;
  let areas;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") {
      json = true;
    } else if (a === "--moment") {
      moment = args[++i];
      if (!moment) return { error: "--moment needs a name, for example --moment create." };
    } else if (a === "--area") {
      const raw = args[++i];
      const parts = (raw ?? "").split(",");
      if (!raw || parts.some((p) => !p)) {
        return { error: "--area needs a comma list of area names, for example --area color,project." };
      }
      areas = parts;
    } else if (a.startsWith("--")) {
      return { error: `Unknown option ${a}.` };
    } else {
      return { error: "list-rules takes no arguments, only options." };
    }
  }
  return { moment, areas, json };
}

// Reads `--name value` pairs. Returns { values } or { errors } with one message per problem.
function parseRecordArgs(args, names, required) {
  const values = {};
  const errors = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("--")) {
      errors.push(`Unexpected argument ${a}.`);
    } else if (!names.includes(a.slice(2))) {
      errors.push(`Unknown option ${a}.`);
    } else if (args[i + 1] === undefined || args[i + 1].startsWith("--")) {
      errors.push(`${a} needs a value.`);
    } else {
      values[a.slice(2)] = args[++i];
    }
  }
  for (const name of required) {
    if (values[name] === undefined && !errors.some((e) => e.startsWith(`--${name} `))) errors.push(`--${name} is required.`);
  }
  return errors.length > 0 ? { errors } : { values };
}

async function runRecord(rest, names, required, usageName, act) {
  const parsed = parseRecordArgs(rest, names, required);
  if (parsed.errors) {
    for (const e of parsed.errors) console.error(e);
    printUsage(usageName);
    return 2;
  }
  try {
    console.log(await act(parsed.values));
    return 0;
  } catch (err) {
    if (err?.code === "RECORD_INPUT" || err?.code === "RECORD_INVALID") {
      for (const p of err.problems) console.error(p);
    } else {
      const known = err?.code === "RULES_DIR_NOT_FOUND";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
    }
    return 2;
  }
}

async function runAdd(rest) {
  const opts = {};
  let list = false;
  let json = false;
  let error;
  const needs = {
    "--form": "--form needs a form name.",
    "--layout": "--layout needs a layout name.",
    "--variant": "--variant needs a variant id.",
    "--look": "--look needs a preset or axis=value pairs, for example --look Studio.",
    "--ground": "--ground needs a ground: light, dark, tinted or contrast.",
    "--into": "--into needs a folder.",
    "--map": "--map needs role=name pairs, for example --map action=lapis.",
  };
  for (let i = 0; i < rest.length && !error; i++) {
    const a = rest[i];
    if (Object.hasOwn(needs, a)) {
      const value = rest[++i];
      if (!value || value.startsWith("--")) error = needs[a];
      else opts[a.slice(2)] = value;
    } else if (a === "--inline" || a === "--force") {
      opts[a.slice(2)] = true;
    } else if (a === "--list") {
      list = true;
    } else if (a === "--json") {
      json = true;
    } else if (a.startsWith("--")) {
      error = `Unknown option ${a}.`;
    } else if (opts.piece === undefined) {
      opts.piece = a;
    } else {
      error = "add takes one element or section.";
    }
  }
  if (!error && list && Object.keys(opts).length > 0) error = "--list takes no element, section or other option, only --json.";
  if (!error && !list && json) error = "--json goes with --list.";
  if (!error && !list && opts.piece === undefined) error = "add needs an element or section name; lazuli add --list shows them.";
  if (error) {
    console.error(error);
    printUsage("add");
    return 2;
  }
  try {
    if (list) {
      console.log(await listPieces({ json }));
      return 0;
    }
    const r = await add({ ...opts, cwd: process.cwd() });
    for (const n of r.notes) console.error(n);
    if (r.exit === 2) return 2;
    console.log(r.markup);
    const told = formatAdd(r);
    if (told) console.error(told);
    return 0;
  } catch (err) {
    if (err?.code === "ADD_INPUT") {
      for (const p of err.problems) console.error(p);
    } else {
      const known = err?.code === "RULES_DIR_NOT_FOUND";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
    }
    return 2;
  }
}

async function runShowCatalog(rest) {
  let out;
  let recipe;
  let error;
  for (let i = 0; i < rest.length && !error; i++) {
    const a = rest[i];
    if (a === "--out") {
      const value = rest[++i];
      if (!value || value.startsWith("--")) error = "--out needs a folder.";
      else out = value;
    } else if (a === "--recipe") {
      const value = rest[++i];
      if (!value || value.startsWith("--")) error = "--recipe needs a recipe id.";
      else recipe = value;
    } else {
      error = a.startsWith("--") ? `Unknown option ${a}.` : `Unexpected argument ${a}.`;
    }
  }
  if (error) {
    console.error(error);
    printUsage("show-catalog");
    return 2;
  }
  try {
    if (recipe !== undefined) {
      const r = await showRecipe({ cwd: process.cwd(), recipe, ...(out !== undefined ? { out } : {}) });
      for (const n of r.notes) console.error(n);
      console.log(`Wrote ${r.file} with the ${r.count} sections of the recipe ${r.recipe.id}.`);
      return 0;
    }
    const r = await showCatalog({ cwd: process.cwd(), ...(out !== undefined ? { out } : {}) });
    for (const n of r.notes) console.error(n);
    console.log(`Wrote ${r.file} with ${r.count} elements and sections.`);
    return 0;
  } catch (err) {
    if (err?.code === "ADD_INPUT") {
      for (const p of err.problems) console.error(p);
    } else {
      const known = err?.code === "RULES_DIR_NOT_FOUND";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
    }
    return 2;
  }
}

async function runSuggestLook(rest) {
  const opts = {};
  let json = false;
  let error;
  for (let i = 0; i < rest.length && !error; i++) {
    const a = rest[i];
    if (a === "--json") {
      json = true;
    } else if (a === "--seed") {
      const value = rest[++i];
      if (!value || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) error = "--seed takes a whole number, for example --seed 7.";
      else opts.seed = Number(value);
    } else if (a === "--recipe") {
      const value = rest[++i];
      if (!value || value.startsWith("--")) error = "--recipe needs a recipe id.";
      else opts.recipe = value;
    } else {
      error = a.startsWith("--") ? `Unknown option ${a}.` : `Unexpected argument ${a}.`;
    }
  }
  if (error) {
    console.error(error);
    printUsage("suggest-look");
    return 2;
  }
  try {
    const r = await suggestLook({ cwd: process.cwd(), ...opts });
    for (const n of r.notes) console.error(n);
    console.log(json ? JSON.stringify(r, null, 2) : formatSuggestion(r));
    return 0;
  } catch (err) {
    if (err?.code === "ADD_INPUT") {
      for (const p of err.problems) console.error(p);
    } else {
      console.error(`Error: ${err?.message ?? err}`);
    }
    return 2;
  }
}

async function runSetHistory(rest) {
  if (rest.length !== 1 || (rest[0] !== "on" && rest[0] !== "off")) {
    console.error(rest.length === 0 ? "set-history needs on or off." : "set-history takes on or off.");
    printUsage("set-history");
    return 2;
  }
  try {
    await setHistory({ value: rest[0] });
    console.log(
      rest[0] === "off"
        ? "The Lazuli history is off: check-design no longer adds this computer's projects to it. Each project still keeps its own .lazuli/fingerprints.jsonl."
        : "The Lazuli history is on: check-design keeps the newest fingerprint of each of your last 50 projects on this computer.",
    );
    return 0;
  } catch (err) {
    console.error(`Error: ${err?.message ?? err}`);
    return 2;
  }
}

async function runForgetHistory(rest) {
  if (rest.length > 0) {
    console.error(rest[0].startsWith("--") ? `Unknown option ${rest[0]}.` : `Unexpected argument ${rest[0]}.`);
    printUsage("forget-history");
    return 2;
  }
  try {
    const { forgotten, emptied } = await forgetHistory();
    if (forgotten > 0) console.log(`Forgot ${forgotten} project${forgotten === 1 ? "" : "s"} from the Lazuli history.`);
    else console.log(emptied ? "Emptied the Lazuli history: none of its lines could be read." : "The Lazuli history was already empty.");
    return 0;
  } catch (err) {
    console.error(`Error: ${err?.message ?? err}`);
    return 2;
  }
}

async function runCheckLicenses(rest) {
  const bad = rest.find((a) => a !== "--json");
  if (bad !== undefined) {
    console.error(bad.startsWith("--") ? `Unknown option ${bad}.` : `Unexpected argument ${bad}.`);
    printUsage("check-licenses");
    return 2;
  }
  try {
    const r = await checkLicenses({ cwd: process.cwd() });
    console.log(rest.includes("--json") ? JSON.stringify(r, null, 2) : formatCheckLicenses(r));
    return r.exit;
  } catch (err) {
    console.error(err?.code === "CHECK_LICENSES_INPUT" ? err.message : `Error: ${err?.message ?? err}`);
    return 2;
  }
}

async function runMeasureReference(rest) {
  const opts = {};
  let error;
  const needs = { "--name": "--name needs the reference's name.", "--kind": "--kind needs site or gallery.", "--take": "--take needs a comma list, for example --take type,rhythm.", "--avoid": "--avoid needs a comma list, for example --avoid palette." };
  for (let i = 0; i < rest.length && !error; i++) {
    const a = rest[i];
    if (Object.hasOwn(needs, a)) {
      const value = rest[++i];
      if (value === undefined || value.startsWith("--")) error = needs[a];
      else opts[a.slice(2)] = value;
    } else if (a === "--width") {
      const raw = rest[++i];
      const parts = (raw ?? "").split(",");
      if (!raw || parts.some((p) => !/^\d+$/.test(p) || Number(p) < 200 || Number(p) > 4000)) error = "--width needs a comma list of pixel widths, for example --width 1440,390.";
      else opts.widths = [...new Set(parts.map(Number))];
    } else if (a.startsWith("--")) {
      error = `Unknown option ${a}.`;
    } else if (opts.target === undefined) {
      opts.target = a;
    } else {
      error = "measure-reference takes one URL or file.";
    }
  }
  if (!error && opts.target === undefined) error = "measure-reference needs a URL, an HTML file or an image of the moodboard folder.";
  if (!error && opts.name === undefined) error = "measure-reference needs --name <text>.";
  if (error) {
    console.error(error);
    printUsage("measure-reference");
    return 2;
  }
  try {
    const r = await measureReference({ cwd: process.cwd(), ...opts });
    for (const n of r.notes) console.error(n);
    console.log([`Measured "${r.entry.name}" (${r.entry.kind}) into ${path.relative(process.cwd(), r.file)}`, `Recorded reference "${r.entry.name}" in ${r.path}`].join("\n"));
    return 0;
  } catch (err) {
    if (err?.code === "REFERENCE_INPUT" || err?.code === "RECORD_INPUT") {
      for (const p of err.problems) console.error(p);
    } else {
      const known = err?.code === "FILE_NOT_FOUND" || err?.code === "BROWSER_NOT_FOUND";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
    }
    return 2;
  }
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  // --help or -h anywhere in the arguments prints that command's usage, before any parsing.
  if (Object.hasOwn(USAGE, cmd) && rest.some((a) => a === "--help" || a === "-h")) {
    console.log(USAGE[cmd].join("\n"));
    return 0;
  }
  if (cmd === "doctor") {
    const bad = rest.find((a) => a !== "--json");
    if (bad) {
      console.error(bad.startsWith("--") ? `Unknown option ${bad}.` : "doctor takes no arguments, only --json.");
      printUsage("doctor");
      return 2;
    }
    try {
      const result = await doctor({ cwd: process.cwd() });
      console.log(rest.includes("--json") ? JSON.stringify(result, null, 2) : formatDoctor(result));
      return result.ok ? 0 : 1;
    } catch (err) {
      console.error(`Error: ${err?.message ?? err}`);
      return 2;
    }
  }
  if (cmd === "--help" || cmd === "-h") {
    console.log(usage());
    return 0;
  }
  await loadCommands();
  if (cmd === "hook") {
    return runHook(rest[0], rest.slice(1));
  }
  if (cmd === "install-hooks") {
    return runInstallHooks(rest);
  }
  if (cmd === "check-design") {
    const parsed = parseCheckArgs(rest);
    if (parsed.error) {
      console.error(parsed.error);
      printUsage("check-design");
      return 2;
    }
    // Set by the post-edit hook: past this many milliseconds the check exits, and Playwright closes the browser it started on exit.
    const deadline = Number(process.env.LAZULI_DEADLINE_MS);
    if (Number.isFinite(deadline) && deadline > 0) {
      setTimeout(() => {
        process.stderr.write(`check-design stopped: it ran past its deadline of ${Math.round(deadline / 100) / 10} s.\n`);
        process.exit(2);
      }, deadline).unref();
    }
    try {
      const result = parsed.asset
        ? await checkDesign({ asset: parsed.asset, ...(parsed.sizes ? { sizes: parsed.sizes } : {}), ...(parsed.areas ? { areas: parsed.areas } : {}), ...(parsed.copyTo ? { copyTo: parsed.copyTo } : {}) })
        : await checkDesign({ record: true, target: parsed.target, screens: parsed.screens, site: parsed.site, ...(parsed.widths ? { widths: parsed.widths } : {}), ...(parsed.height ? { height: parsed.height } : {}), ...(parsed.areas ? { areas: parsed.areas } : {}), ...(parsed.copyTo ? { copyTo: parsed.copyTo } : {}) });
      console.log(parsed.json ? JSON.stringify(result, null, 2) : formatReport(result));
      // A norm that could not be checked (its measurer failed) exits 1 like a fail.
      return result.findings.some((f) => f.level === "fail") || result.uncheckedNorms?.length > 0 ? 1 : 0;
    } catch (err) {
      const known = err?.code === "BROWSER_NOT_FOUND" || err?.code === "FILE_NOT_FOUND" || err?.code === "UNKNOWN_AREA" || err?.code === "RULES_DIR_NOT_FOUND" || err?.code === "SCREENS_INPUT" || err?.code === "ASSET_INPUT" || err?.code === "HEIGHT_INPUT";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
      return 2;
    }
  }
  if (cmd === "capture") {
    const parsed = parseCaptureArgs(rest);
    if (parsed.error) {
      console.error(parsed.error);
      printUsage("capture");
      return 2;
    }
    try {
      const m = await capture({ target: parsed.target, ...(parsed.widths ? { widths: parsed.widths } : {}), frames: parsed.wait });
      for (const n of m.notes) console.error(n);
      // With --wait, stdout carries only the decision: the usual lines go to stderr.
      (parsed.wait ? console.error : console.log)(
        [
          `Capture folder: ${m.dir}`,
          "Next, in this order:",
          `  1. First look: give ${m.blind.prompt} to a reader who has not seen the project.`,
          "  2. lazuli record-first-look --file <answers.json>",
          `  3. Review: give ${path.join(m.dir, "review.md")} to a separate reviewer; it reads the stored first look.`,
          "  4. lazuli record-review --file <verdict.json>",
          'No reader or reviewer available: record the review as pending (verdict "pending" with a reason). The gate stays closed.',
          "The first look folder is outside the project on purpose and lives until record-first-look removes it. If the system cleaned it first, run capture again.",
        ].join("\n"),
      );
      if (!parsed.wait) return 0;
      const { DEFAULT_TIMEOUT_MINUTES, abortOnSigint, serveOptions } = await import("../src/options-app/server.mjs");
      const aborter = new AbortController();
      const release = abortOnSigint(aborter);
      try {
        return (await serveOptions({ folder: m.dir, kind: "review", open: !parsed.noOpen, timeoutMs: (parsed.timeout ?? DEFAULT_TIMEOUT_MINUTES) * 60 * 1000, signal: aborter.signal })).code;
      } finally {
        release();
      }
    } catch (err) {
      const known = err?.code === "BROWSER_NOT_FOUND" || err?.code === "FILE_NOT_FOUND";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
      return 2;
    }
  }
  if (cmd === "check-goals") {
    const bad = rest.find((a) => a.startsWith("--"));
    if (bad || rest.length > 1) {
      console.error(bad ? `Unknown option ${bad}.` : "check-goals takes at most one URL or file path.");
      printUsage("check-goals");
      return 2;
    }
    try {
      const gate = await checkGoals({ cwd: process.cwd(), ...(rest[0] ? { target: rest[0] } : {}) });
      console.log(formatGate(gate));
      return gate.passed ? 0 : 1;
    } catch (err) {
      if (err?.code === "RECORD_INVALID") {
        for (const p of err.problems) console.error(p);
      } else {
        console.error(err?.code === "NO_LAZULI_MD" ? err.message : `Error: ${err?.message ?? err}`);
      }
      return 2;
    }
  }
  if (cmd === "draft-memo") {
    let target;
    let out;
    const errors = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === "--out") {
        out = rest[++i];
        if (!out || out.startsWith("--")) {
          errors.push("--out needs a file path.");
          out = undefined;
        }
      } else if (a.startsWith("--")) {
        errors.push(`Unknown option ${a}.`);
      } else if (target === undefined) {
        target = a;
      } else {
        errors.push("draft-memo takes at most one URL or file path.");
      }
    }
    if (errors.length > 0) {
      for (const e of errors) console.error(e);
      printUsage("draft-memo");
      return 2;
    }
    try {
      const memo = await draftMemo({ cwd: process.cwd(), ...(target ? { target } : {}) });
      const file = path.resolve(process.cwd(), out ?? path.join(".lazuli", "decisions-draft.md"));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, memo.text);
      console.log(`Wrote ${file}`);
      if (memo.gaps.length > 0) {
        console.log(["Gaps:", ...memo.gaps.map((g) => `  - ${g}`)].join("\n"));
      }
      return memo.gaps.length > 0 ? 1 : 0;
    } catch (err) {
      if (err?.code === "RECORD_INVALID") {
        for (const p of err.problems) console.error(p);
      } else {
        const known = err?.code === "NO_LAZULI_MD" || err?.code === "RULES_DIR_NOT_FOUND";
        console.error(known ? err.message : `Error: ${err?.message ?? err}`);
      }
      return 2;
    }
  }
  if (cmd === "list-rules") {
    const parsed = parseListRulesArgs(rest);
    if (parsed.error) {
      console.error(parsed.error);
      printUsage("list-rules");
      return 2;
    }
    try {
      const out = await listRules({ cwd: process.cwd(), ...(parsed.moment ? { moment: parsed.moment } : {}), ...(parsed.areas ? { areas: parsed.areas } : {}) });
      console.log(parsed.json ? JSON.stringify({ rules: out.rules, projectProblems: out.projectProblems }, null, 2) : formatRules(out));
      return out.projectProblems.length > 0 ? 1 : 0;
    } catch (err) {
      const known = err?.code === "LIST_RULES_INPUT" || err?.code === "RULES_DIR_NOT_FOUND";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
      return 2;
    }
  }
  if (cmd === "render-options") {
    let folder;
    let widths;
    let height;
    let screens;
    let baseline;
    let embed = false;
    let json = false;
    let wait = false;
    let noOpen = false;
    let timeout;
    let error;
    for (let i = 0; i < rest.length && !error; i++) {
      const a = rest[i];
      if (a === "--json") {
        json = true;
      } else if (a === "--wait") {
        wait = true;
      } else if (a === "--no-open") {
        noOpen = true;
      } else if (a === "--timeout") {
        const raw = rest[++i];
        const parsed = parseTimeout(raw);
        if (parsed.error) error = parsed.error;
        else timeout = parsed.minutes;
      } else if (a === "--embed") {
        embed = true;
      } else if (a === "--baseline") {
        baseline = rest[++i];
        if (!baseline || baseline.startsWith("--")) error = "--baseline needs a URL or an HTML file path made without the kit for the same brief.";
      } else if (a === "--width") {
        const raw = rest[++i];
        const parts = (raw ?? "").split(",");
        if (!raw || parts.some((p) => !/^\d+$/.test(p) || Number(p) < 200 || Number(p) > 4000)) {
          error = "--width needs a comma list of pixel widths, for example --width 1440.";
        } else {
          widths = [...new Set(parts.map(Number))];
        }
      } else if (a === "--height") {
        const parsed = parseHeight(rest[++i]);
        if (parsed.error) error = parsed.error;
        else height = parsed.height;
      } else if (a === "--screens") {
        const raw = rest[++i];
        if (!/^[0-9]+$/.test(raw ?? "") || Number(raw) < 1) error = "--screens needs a whole number of 1 or more, for example --screens 3.";
        else screens = Number(raw);
      } else if (a.startsWith("--")) {
        error = `Unknown option ${a}.`;
      } else if (folder === undefined) {
        folder = a;
      } else {
        error = "render-options takes one folder.";
      }
    }
    if (!error && !wait && (noOpen || timeout !== undefined)) error = "--no-open and --timeout go with --wait.";
    if (!error && wait && json) error = "--json prints the measures; with --wait stdout carries the decision, so use one or the other.";
    if (!error && folder === undefined) error = "render-options needs the folder that holds the option HTML files.";
    if (error) {
      console.error(error);
      printUsage("render-options");
      return 2;
    }
    try {
      const r = await renderOptions({ folder, ...(widths ? { widths } : {}), ...(height ? { height } : {}), ...(screens ? { screens } : {}), ...(baseline ? { baseline } : {}), embed, frames: wait });
      // With --wait, stdout carries only the decision: the usual lines go to stderr.
      const print = wait ? (text) => console.error(text) : (text) => console.log(text);
      if (json) {
        console.log(JSON.stringify(r, null, 2));
      } else {
        const lines = r.widths.filter((w) => r.sheets[String(w)]).map((w) => `Sheet at ${w} px: ${r.sheets[String(w)]}`);
        for (const o of r.options) {
          lines.push(`${o.file}  ${r.widths.map((w) => `${w}: ${optionLabel(o.measures[String(w)], o.findings.filter((f) => f.width === w), o.notes?.[String(w)], screensNote(r.screensAt?.[String(w)] ?? r.screens, r.height), o.distances?.[String(w)], o.leansOn?.lines?.[String(w)]).join("; ")}`).join(" | ")}`);
        }
        if (r.options.some((o) => (o.distances && Object.keys(o.distances).length > 0) || Object.values(o.leansOn?.distance ?? {}).some((v) => v !== null))) lines.push(STRUCTURE_READS);
        if (r.kept?.length) lines.push(...r.kept.map((w) => `Kept the earlier measures at ${w} px.`));
        if (r.dropped?.length) lines.push(...r.dropped.map((w) => droppedLine(r, w)));
        if (r.missingSheets?.length) lines.push(...r.missingSheets.map((w) => `The earlier sheet at ${w} px is missing; run that width again.`));
        lines.push(`Page with every option: ${r.index}`);
        lines.push(`Measures: ${r.jsonPath}`);
        print(lines.join("\n"));
      }
      if (!wait) return 0;
      const { DEFAULT_TIMEOUT_MINUTES, abortOnSigint, serveOptions } = await import("../src/options-app/server.mjs");
      const aborter = new AbortController();
      const release = abortOnSigint(aborter);
      try {
        return (await serveOptions({ folder: r.folder, open: !noOpen, timeoutMs: (timeout ?? DEFAULT_TIMEOUT_MINUTES) * 60 * 1000, signal: aborter.signal })).code;
      } finally {
        release();
      }
    } catch (err) {
      const known = err?.code === "OPTIONS_INPUT" || err?.code === "HEIGHT_INPUT" || err?.code === "COMPARE_INPUT" || err?.code === "FILE_NOT_FOUND" || err?.code === "BROWSER_NOT_FOUND" || err?.code === "RULES_DIR_NOT_FOUND";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
      return 2;
    }
  }
  if (cmd === "compare-designs") {
    let target;
    let baseline;
    let options;
    let height;
    let widths;
    let json = false;
    let error;
    for (let i = 0; i < rest.length && !error; i++) {
      const a = rest[i];
      if (a === "--json") {
        json = true;
      } else if (a === "--height") {
        const parsed = parseHeight(rest[++i]);
        if (parsed.error) error = parsed.error;
        else height = parsed.height;
      } else if (a === "--options") {
        options = rest[++i];
        if (!options || options.startsWith("--")) error = "--options needs the folder that holds the option HTML files.";
      } else if (a === "--baseline") {
        baseline = rest[++i];
        if (!baseline || baseline.startsWith("--")) error = "--baseline needs a URL or an HTML file path made without the kit for the same brief.";
      } else if (a === "--width") {
        const raw = rest[++i];
        const parts = (raw ?? "").split(",");
        if (!raw || parts.some((p) => !/^\d+$/.test(p) || Number(p) < 200 || Number(p) > 4000)) {
          error = "--width needs a comma list of pixel widths, for example --width 1440,390.";
        } else {
          widths = [...new Set(parts.map(Number))];
        }
      } else if (a.startsWith("--")) {
        error = `Unknown option ${a}.`;
      } else if (target === undefined) {
        target = a;
      } else {
        error = "compare-designs takes one target; give the baseline with --baseline.";
      }
    }
    if (!error && height !== undefined && options === undefined) error = "--height goes with --options: it is the viewport height each option is read at.";
    if (!error && options !== undefined && target !== undefined) error = "compare-designs takes a target or --options <folder>, not both.";
    if (!error && target === undefined && options === undefined) error = "compare-designs needs a URL or an HTML file path.";
    if (!error && baseline === undefined) error = "compare-designs needs --baseline <url-or-path>, a page made without the kit for the same brief.";
    if (error) {
      console.error(error);
      printUsage("compare-designs");
      return 2;
    }
    try {
      if (options !== undefined) {
        const many = await compareOptions({ folder: options, baseline, ...(widths ? { widths } : {}), ...(height ? { height } : {}) });
        console.log(json ? JSON.stringify(many, null, 2) : formatCompareOptions(many));
        return 0;
      }
      const r = await compareDesigns({ target, baseline, ...(widths ? { widths } : {}) });
      console.log(json ? JSON.stringify(r, null, 2) : formatCompare(r));
      return 0;
    } catch (err) {
      const known = err?.code === "COMPARE_INPUT" || err?.code === "FILE_NOT_FOUND" || err?.code === "BROWSER_NOT_FOUND";
      console.error(known ? err.message : `Error: ${err?.message ?? err}`);
      return 2;
    }
  }
  if (cmd === "map-page") {
    let target;
    let piece;
    let task;
    let width;
    let error;
    for (let i = 0; i < rest.length && !error; i++) {
      const a = rest[i];
      if (a === "--piece" || a === "--task") {
        const value = rest[++i];
        if (!value || value.startsWith("--")) error = a === "--piece" ? "--piece needs the name of a goal's piece." : "--task needs a task id.";
        else if (a === "--piece") piece = value;
        else task = value;
      } else if (a === "--width") {
        const raw = rest[++i];
        if (!raw || !/^\d+$/.test(raw) || Number(raw) < 200 || Number(raw) > 4000) error = "--width needs one pixel width, for example --width 390.";
        else width = Number(raw);
      } else if (a.startsWith("--")) {
        error = `Unknown option ${a}.`;
      } else if (target === undefined) {
        target = a;
      } else {
        error = "map-page takes one URL or file path.";
      }
    }
    if (!error && piece === undefined && task === undefined) error = "map-page needs --piece <name> to start a task or --task <id> to continue one.";
    if (error) {
      console.error(error);
      printUsage("map-page");
      return 2;
    }
    try {
      const { manifest, step, summary } = await mapPage({ cwd: process.cwd(), ...(target !== undefined ? { target } : {}), ...(piece !== undefined ? { piece } : {}), ...(task !== undefined ? { task } : {}), ...(width !== undefined ? { width } : {}) });
      for (const n of step.notes) console.error(n);
      // A step that ends the task (a navigation stopped, a page that could not be opened) prints the summary.
      if (summary) {
        console.log(summary);
        return 0;
      }
      console.log([`Task ${manifest.taskId}, step ${step.step}: ${step.offered.total} actions, ${step.offered.firstView} in the first view.`, `Tester prompt: ${path.join(manifest.dir, "tester.md")}`].join("\n"));
      return 0;
    } catch (err) {
      if (err?.code === "TASK_INPUT") {
        for (const p of err.problems) console.error(p);
      } else {
        const known = err?.code === "FILE_NOT_FOUND" || err?.code === "BROWSER_NOT_FOUND";
        console.error(known ? err.message : `Error: ${err?.message ?? err}`);
      }
      return 2;
    }
  }
  if (cmd === "measure-reference") {
    return runMeasureReference(rest);
  }
  if (cmd === "record-task") {
    return runRecord(rest, ["file"], ["file"], "record-task", async (v) => {
      const r = await recordTaskStep({ cwd: process.cwd(), file: v.file });
      return r.summary ?? r.next;
    });
  }
  if (cmd === "record-break") {
    return runRecord(rest, ["rule", "piece", "target", "effect", "check", "status"], ["rule", "piece", "status"],
      "record-break",
      async (v) => {
        const r = await recordBreak({ cwd: process.cwd(), ...v });
        for (const n of r.notes) console.error(n);
        return r.rules.map((id) => `Recorded break ${id} on ${r.piece} (${r.status}) in ${r.path}`).join("\n");
      });
  }
  if (cmd === "record-decision") {
    return runRecord(rest, ["decision", "piece", "target", "goal", "rule", "measure"], ["decision", "piece", "goal", "rule", "measure"],
      "record-decision",
      async (v) => {
        const r = await recordDecision({ cwd: process.cwd(), ...v });
        for (const n of r.notes) console.error(n);
        return `Recorded decision "${r.decision}" on ${r.piece} in ${r.path}`;
      });
  }
  if (cmd === "record-library") {
    return runRecord(rest, ["name", "source", "license", "use", "status", "reason"], ["name", "source", "license", "use", "status"],
      "record-library",
      async (v) => {
        const r = await recordLibrary({ cwd: process.cwd(), ...v });
        for (const n of r.notes) console.error(n);
        const lines = [`Recorded library ${r.name} (${r.status}) in ${r.path}`];
        if (r.message) lines.push(r.message);
        if (r.decision) lines.push("Log the choice as a decision:", r.decision);
        return lines.join("\n");
      });
  }
  if (cmd === "record-first-look") {
    return runRecord(rest, ["file"], ["file"], "record-first-look", (v) => recordFirstLook({ cwd: process.cwd(), file: v.file }));
  }
  if (cmd === "record-review") {
    return runRecord(rest, ["file"], ["file"], "record-review", (v) => recordReview({ cwd: process.cwd(), file: v.file }));
  }
  if (cmd === "add") {
    return runAdd(rest);
  }
  if (cmd === "show-catalog") {
    return runShowCatalog(rest);
  }
  if (cmd === "check-licenses") {
    return runCheckLicenses(rest);
  }
  if (cmd === "suggest-look") {
    return runSuggestLook(rest);
  }
  if (cmd === "set-history") {
    return runSetHistory(rest);
  }
  if (cmd === "forget-history") {
    return runForgetHistory(rest);
  }
  const known = COMMANDS.find((c) => c.name === cmd);
  if (known?.runs === "agent") {
    console.log(`This runs inside your AI agent: /lazuli ${cmd}`);
    return 0;
  }
  if (cmd === "start-project") {
    let mode;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "--mode" && (rest[i + 1] === "director" || rest[i + 1] === "delegate")) {
        mode = rest[++i];
      } else if (rest[i] === "--mode") {
        console.error("--mode needs director or delegate.");
        return 2;
      } else {
        console.error(`Unknown argument ${rest[i]}.`);
        printUsage("start-project");
        return 2;
      }
    }
    try {
      const { created, path } = await startProject({ cwd: process.cwd(), ...(mode ? { mode } : {}) });
      console.log(created ? `Created ${path}` : `LAZULI.md already exists at ${path}, left untouched.${mode ? " Its mode was not changed." : ""}`);
      return 0;
    } catch (err) {
      console.error(`Error: ${err?.message ?? err}`);
      return 2;
    }
  }
  if (cmd === "install") {
    let target;
    let agentsTarget;
    for (let i = 0; i < rest.length; i++) {
      if ((rest[i] === "--target" || rest[i] === "--agents-target") && rest[i + 1] && !rest[i + 1].startsWith("--")) {
        if (rest[i] === "--target") target = rest[i + 1];
        else agentsTarget = rest[i + 1];
        i += 1;
      } else if (rest[i] === "--target" || rest[i] === "--agents-target") {
        console.error(`${rest[i]} needs a folder.`);
        return 2;
      } else {
        printUsage("install");
        return 2;
      }
    }
    try {
      const options = { ...(target ? { target } : {}), ...(agentsTarget ? { agentsTarget } : {}) };
      const done = await install(options);
      const lines = ["Installed (existing lazuli* copies in the target were replaced):", ...done.map((d) => `  ${d}`)];
      const where = resolveAgentsTarget({ target: target ?? defaultTarget(), agentsTarget });
      if (!where.beside && done.some((d) => d.endsWith(".md") && path.resolve(d).startsWith(path.resolve(where.dir)))) {
        lines.push(`The agents (lazuli-first-look, lazuli-design-reviewer, lazuli-task-tester) are in ${where.dir}. To use them in Claude Code, move them to your agents folder (for example ~/.claude/agents), or run install again with --agents-target <dir>.`);
      }
      console.log(lines.join("\n"));
      if (done.recordNote) console.error(done.recordNote);
      return 0;
    } catch (err) {
      console.error(`Error: ${err?.message ?? err}`);
      return 2;
    }
  }
  console.log(usage());
  return 2;
}

process.exitCode = await main(process.argv.slice(2));

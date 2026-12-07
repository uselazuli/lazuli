import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toUrl } from "../browser.mjs";
import { isAssetGoal, isOptionsGoal, readLazuliMd } from "../project/lazuli-md.mjs";
import { gateStatus as realGateStatus } from "../project/gate.mjs";
import { identity } from "../project/match.mjs";
import { readEdits, recordEdit } from "../project/edits.mjs";
import { writeFileAtomic } from "../project/records.mjs";
import { isLoopbackHost } from "../project/tasks.mjs";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";

// Implementation tolerances, not rules. The cap is the whole budget of one edit, for every target together.
export const HOOK_CHECK_CAP_MS = 150000;
export const HOOK_WIDTHS = [1440];
export const MAX_HOOK_TARGETS = 3;
export const ADDITIONAL_CONTEXT_CAP = 4000;

const KIT_BIN = fileURLToPath(new URL("../../bin/lazuli.mjs", import.meta.url));
const HTML = new Set([".html", ".htm"]);
const STYLE = new Set([".css"]);
// Component and preprocessor files: watched only when a goal has a URL Target (a dev server renders them).
const SOURCE = new Set([".jsx", ".tsx", ".vue", ".svelte", ".astro", ".scss", ".sass", ".less"]);
const CUT = " (cut; read the full report)";
const SILENT = { exitCode: 0, stdout: "" };

const out = (obj) => ({ exitCode: 0, stdout: JSON.stringify(obj) });
const firstLine = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).find((l) => l !== "") ?? "unknown error";
function isUrlTarget(target, cwd) {
  try {
    return !toUrl(target, cwd).startsWith("file:");
  } catch {
    return false;
  }
}

function isLocalhost(target, cwd) {
  try {
    return isLoopbackHost(new URL(toUrl(target, cwd)).hostname);
  } catch {
    return false;
  }
}

function isExistingFile(target, cwd) {
  const url = toUrl(target, cwd);
  return url.startsWith("file:") && existsSync(fileURLToPath(url));
}

function inside(child, parent) {
  const norm = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  const rel = path.relative(norm(parent), norm(child));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

// Stops a check and everything it started (check-design starts a browser).
function killTree(child) {
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
    } else {
      process.kill(-child.pid, "SIGKILL");
    }
  } catch {
    // already gone
  }
}

// The areas the hook checks: every area check-design would load for this project (the kit, or
// LAZULI_RULES_DIR, and the project's learned rules) except motion and content, which do not fit the hook's
// budget: the motion recording, and the extreme content cases (a source open and six case pages per width).
// check-design --area motion runs after motion work, check-design --area content after writing copy.
async function hookAreas(cwd) {
  const kit = await loadKit({ dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR], projectDir: path.join(cwd, ".lazuli", "rules") });
  return kit.areas.map((a) => a.area).filter((a) => a !== "motion" && a !== "content");
}

// Runs check-design in its own process, so a hung page can be stopped with its browser. A kit that cannot be
// loaded gives no check (never a run that would record motion).
function defaultRunCheck(bin) {
  return async (target, cwd, capMs) => {
    let areas;
    try {
      areas = await hookAreas(cwd);
    } catch (err) {
      return { status: 2, result: null, error: err?.message ?? String(err) };
    }
    return runChild(bin, target, cwd, capMs, areas);
  };
}

function runChild(bin, target, cwd, capMs, areas) {
  return new Promise((resolve) => {
      let child;
      try {
        // --area goes after --json, so the target stays the argument after check-design.
        child = spawn(process.execPath, [bin, "check-design", target, "--width", HOOK_WIDTHS.join(","), "--json", "--area", areas.join(",")], {
          cwd,
          // The check stops itself at this deadline even if this hook is killed first (an interrupt), so its browser goes too.
          // LAZULI_SHEETS off, so the check writes no review sheet (the chart sheet) into the project on every edit.
          env: { ...process.env, LAZULI_DEADLINE_MS: String(Math.max(1, Math.floor(capMs))), LAZULI_SHEETS: "off" },
          windowsHide: true,
          detached: process.platform !== "win32",
          stdio: ["ignore", "pipe", "pipe"],
        });
      } catch (err) {
        resolve({ status: 2, result: null, error: err?.message ?? String(err) });
        return;
      }
      let stdout = "";
      let stderr = "";
      let done = false;
      const finish = (value) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(value);
        }
      };
      const timer = setTimeout(() => {
        killTree(child);
        // Do not wait for the pipes: a leftover grandchild could hold them open.
        child.stdout.destroy();
        child.stderr.destroy();
        finish({ status: 2, result: null, error: `the check ran past ${Math.round(capMs / 100) / 10} s and was stopped` });
      }, Math.max(0, capMs));
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("error", (err) => finish({ status: 2, result: null, error: err?.message ?? String(err) }));
      child.on("close", (status) => {
        if (status === 0 || status === 1) {
          try {
            finish({ status, result: JSON.parse(stdout), error: null });
            return;
          } catch {
            finish({ status: 2, result: null, error: `check-design printed no report. ${stderr}` });
            return;
          }
        }
        finish({ status: status ?? 2, result: null, error: stderr || `check-design exited with ${status}` });
      });
    });
}

export function summarizeForAgent(result, file) {
  const findings = result?.findings ?? [];
  const fails = findings.filter((f) => f.level === "fail");
  const hints = findings.filter((f) => f.level === "hint");
  // A declared move is never a fail; it is counted so the agent sees the hint was explained.
  const declared = findings.filter((f) => f.level === "declared");
  const parts = [`Lazuli check-design after editing ${file}: ${result?.target} at ${HOOK_WIDTHS.join(", ")} px, ${fails.length} fail, ${hints.length} hint${declared.length > 0 ? `, ${declared.length} declared` : ""}.`];
  if (fails.length > 0) {
    parts.push(`Fails: ${fails.map((f) => `${f.ruleId} ${f.name}: ${String(f.message ?? "").replace(/\.+$/, "")}`).join("; ")}.`);
  }
  if ((result?.uncheckedNorms ?? []).length > 0) {
    parts.push(`Not checked (measurer failed): ${result.uncheckedNorms.join(", ")}.`);
  }
  parts.push(`Full report: ${result?.reportPath}.`);
  return capText(parts.join(" "));
}

function capText(text) {
  return text.length <= ADDITIONAL_CONTEXT_CAP ? text : `${text.slice(0, ADDITIONAL_CONTEXT_CAP - CUT.length)}${CUT}`;
}

const couldNotCheck = (target, error) => `Lazuli could not check ${target} after this edit: ${firstLine(error).replace(/\.+$/, "")}. The edit is not blocked.`;

// A goal Target that cannot be read as a URL or path is reported, never thrown.
function pickTargets(file, ext, md, cwd) {
  if (HTML.has(ext)) {
    return { targets: [file], skipped: 0, bad: [] };
  }
  const seen = new Set();
  const found = [];
  const bad = [];
  for (const g of md.goals ?? []) {
    // A derived piece or a symbol is not a page: it is checked with --asset, so it never takes a page's place. Nor is a folder of options.
    if (!g.target || isAssetGoal(g) || isOptionsGoal(g)) {
      continue;
    }
    try {
      if (!(isExistingFile(g.target, cwd) || isLocalhost(g.target, cwd))) {
        continue;
      }
      const id = identity(g.target, cwd);
      if (!seen.has(id)) {
        seen.add(id);
        found.push(g.target);
      }
    } catch (err) {
      bad.push(couldNotCheck(g.target, err?.message ?? String(err)));
    }
  }
  return { targets: found.slice(0, MAX_HOOK_TARGETS), skipped: Math.max(0, found.length - MAX_HOOK_TARGETS), bad };
}

// Each check of an edit overwrites .lazuli/report.json, so the hook keeps its own copy per target:
// .lazuli/reports/hook-<n>.json, n the 1-based target index in this edit (replaced by the next edit).
async function keepReport(result, cwd, n) {
  const copy = path.join(cwd, ".lazuli", "reports", `hook-${n}.json`);
  try {
    await fs.mkdir(path.dirname(copy), { recursive: true });
    await writeFileAtomic(copy, JSON.stringify(result, null, 2));
    return { ...result, reportPath: copy };
  } catch {
    return result;
  }
}

const inputCwd = (input) => path.resolve(typeof input?.cwd === "string" && input.cwd !== "" ? input.cwd : process.cwd());

// The project folder install-hooks wrote in the args (--project) wins over the session cwd, which can be a subfolder.
// An install made before that option has none, and the session cwd is used as before.
const projectOf = (sessionCwd, deps) => (typeof deps.projectDir === "string" && deps.projectDir !== "" ? path.resolve(deps.projectDir) : sessionCwd);

export async function handlePostEdit(input, deps = {}) {
  const started = Date.now();
  const capMs = deps.capMs ?? HOOK_CHECK_CAP_MS;
  const runCheck = deps.runCheck ?? defaultRunCheck(deps.bin ?? KIT_BIN);
  const sessionCwd = inputCwd(input);
  const cwd = projectOf(sessionCwd, deps);
  const raw = input?.tool_input?.file_path;
  if (typeof raw !== "string" || raw === "") {
    return SILENT;
  }
  const md = await readLazuliMd(cwd);
  if (md === null) {
    return SILENT;
  }
  // A relative file_path is relative to where the session is, not to the project folder.
  const file = path.resolve(sessionCwd, raw);
  if (inside(file, path.join(cwd, ".lazuli"))) {
    return SILENT;
  }
  const ext = path.extname(file).toLowerCase();
  const watched = HTML.has(ext) || STYLE.has(ext) || (SOURCE.has(ext) && (md.goals ?? []).some((g) => g.target && !isOptionsGoal(g) && isUrlTarget(g.target, cwd)));
  if (!watched) {
    return SILENT;
  }

  const notes = [];
  try {
    await recordEdit({ cwd, sessionId: input.session_id, file });
  } catch (err) {
    notes.push(`Lazuli could not record this edit in .lazuli/edits.json: ${firstLine(err?.message)}`);
  }

  const { targets, skipped, bad } = pickTargets(file, ext, md, cwd);
  if (skipped > 0) {
    notes.push(`${skipped} more goal target${skipped === 1 ? " was" : "s were"} skipped (at most ${MAX_HOOK_TARGETS} per edit); run check-design on ${skipped === 1 ? "it" : "them"} by hand.`);
  }
  const summaries = [];
  const failures = [...bad];
  const notReached = [];
  for (const [i, target] of targets.entries()) {
    const left = capMs - (Date.now() - started);
    if (left <= 0) {
      notReached.push(target);
      continue;
    }
    let r;
    try {
      r = await runCheck(target, cwd, left);
    } catch (err) {
      r = { status: 2, result: null, error: err?.message ?? String(err) };
    }
    if ((r?.status === 0 || r?.status === 1) && r.result) {
      summaries.push(summarizeForAgent(await keepReport(r.result, cwd, i + 1), file));
    } else {
      failures.push(couldNotCheck(target, r?.error));
    }
  }
  if (notReached.length > 0) {
    notes.push(`Not checked, the time ran out: ${notReached.join(", ")}.`);
  }

  const obj = {};
  if (summaries.length > 0) {
    obj.hookSpecificOutput = { hookEventName: "PostToolUse", additionalContext: capText([...summaries, ...notes].join("\n")) };
  }
  const message = [...failures, ...(summaries.length > 0 ? [] : notes)];
  if (message.length > 0) {
    obj.systemMessage = message.join(" ");
  }
  return Object.keys(obj).length > 0 ? out(obj) : SILENT;
}

// The session id the post-edit hook used for this session (recordEdit files a missing id under "unknown").
function sessionKey(id) {
  return id === undefined || id === null || String(id) === "__proto__" ? "unknown" : String(id);
}

const oneLine = (items) => items.map((i) => String(i).replace(/\.+$/, "")).join("; ");

export async function handleStop(input, deps = {}) {
  const gateStatus = deps.gateStatus ?? realGateStatus;
  const cwd = projectOf(inputCwd(input), deps);
  const md = await readLazuliMd(cwd);
  if (md === null) {
    return SILENT;
  }
  const edits = await readEdits(cwd);
  // An edits.json that cannot be read may hide an edit of this session, so it counts as edited.
  if (!edits.corrupt && !Object.hasOwn(edits.sessions, sessionKey(input?.session_id))) {
    return SILENT;
  }
  let gate;
  try {
    gate = await gateStatus({ cwd, md });
  } catch (err) {
    if (err?.code !== "RECORD_INVALID") {
      throw err;
    }
    const problems = Array.isArray(err.problems) && err.problems.length > 0 ? err.problems : [err.message];
    gate = { mode: md.mode ?? "director", passed: false, items: problems, notes: [] };
  }
  if (gate.passed) {
    return SILENT;
  }
  const delegate = gate.mode === "delegate";
  const active = input?.stop_hook_active === true;
  if (gate.items.length === 0) {
    // Nothing is gated (no goal has a Target): never block on an empty list.
    if (!delegate || active || gate.notes.length === 0) {
      return SILENT;
    }
    return out({ systemMessage: `Lazuli effect gate (delegate mode) has nothing it can check: ${gate.notes.join(" ")}` });
  }
  if (delegate && !active) {
    return out({
      decision: "block",
      reason: [
        "Lazuli effect gate (delegate mode) is open:",
        ...gate.items.map((i) => `- ${i}`),
        "Record the checks (capture, first look, review-design), and review the breaks with review-design or revert them, then finish. To turn this gate off: lazuli install-hooks --remove.",
      ].join("\n"),
    });
  }
  const label = delegate ? "delegate mode, already asked once" : "director mode";
  return out({ systemMessage: `Lazuli effect gate (${label}) is open: ${oneLine(gate.items)}. You decide whether to deliver.` });
}

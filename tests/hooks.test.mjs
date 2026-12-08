import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { handlePostEdit, handleStop, summarizeForAgent, HOOK_CHECK_CAP_MS, ADDITIONAL_CONTEXT_CAP } from "../src/commands/hooks.mjs";
import { readEdits, recordEdit } from "../src/project/edits.mjs";
import { appendRecord } from "../src/project/records.mjs";
import { targetKey } from "../src/project/match.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";

const GOAL = (piece, target) => [`- Piece: ${piece}`, ...(target ? [`  - Target: ${target}`] : []), "  - Understand: a", "  - Feel: b", "  - Do: c"];

function lazuli({ mode = "director", goals = [GOAL("Home", "./index.html")] } = {}) {
  return ["# LAZULI.md", "", ...(mode ? ["## Mode", "", mode, ""] : []), "## Goals", "", ...goals.flat(), ""].join("\n");
}

async function project({ md = lazuli(), sub } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-hooks-"));
  const cwd = sub ? path.join(root, sub) : root;
  await fs.mkdir(cwd, { recursive: true });
  if (md !== null) await fs.writeFile(path.join(cwd, "LAZULI.md"), md);
  await fs.writeFile(path.join(cwd, "index.html"), "<p>x</p>");
  await fs.writeFile(path.join(cwd, "about.html"), "<p>y</p>");
  await fs.writeFile(path.join(cwd, "style.css"), "p{}");
  return { root, cwd };
}

async function withProject(opts, fn) {
  const { root, cwd } = await project(opts);
  try {
    await fn(cwd);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

const edit = (cwd, file, extra = {}) => ({ session_id: "s1", cwd, hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: file }, ...extra });

const RESULT = (target) => ({
  target,
  findings: [
    { ruleId: "C1", name: "Contrast", level: "fail", width: 1440, message: "text is too faint" },
    { ruleId: "T2", name: "Measure", level: "hint", width: 1440, message: "lines are long" },
    { ruleId: "S3", name: "Spacing", level: "pass", width: 1440, message: "ok" },
  ],
  uncheckedNorms: [],
  reportPath: "/x/.lazuli/report.json",
});

function stub(result = RESULT) {
  const calls = [];
  const runCheck = async (target, cwd, capMs) => {
    calls.push({ target, cwd, capMs });
    return { status: 1, result: result(target), error: null };
  };
  return { calls, runCheck };
}

test("an HTML edit runs one check and returns additionalContext with the fails", async () => {
  await withProject({}, async (cwd) => {
    const s = stub();
    const file = path.join(cwd, "index.html");
    const out = await handlePostEdit(edit(cwd, file), { runCheck: s.runCheck });
    assert.equal(out.exitCode, 0);
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].target, file);
    const parsed = JSON.parse(out.stdout);
    assert.equal(parsed.hookSpecificOutput.hookEventName, "PostToolUse");
    const ctx = parsed.hookSpecificOutput.additionalContext;
    assert.ok(ctx.startsWith(`Lazuli check-design after editing ${file}: ${file} at 1440 px, 1 fail, 1 hint.`), ctx);
    assert.match(ctx, /Fails: C1 Contrast: text is too faint\./);
    const copy = path.join(cwd, ".lazuli", "reports", "hook-1.json");
    assert.ok(ctx.endsWith(`Full report: ${copy}.`), ctx);
    assert.equal(JSON.parse(await fs.readFile(copy, "utf8")).target, file);
  });
});

test("with projectDir, an edit from a subfolder session checks and records in the project", async () => {
  await withProject({}, async (cwd) => {
    const sub = path.join(cwd, "src", "pages");
    await fs.mkdir(sub, { recursive: true });
    const s = stub();
    // A relative file_path is read from the session cwd.
    const out = await handlePostEdit(edit(sub, path.join("..", "..", "index.html")), { runCheck: s.runCheck, projectDir: cwd });
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].target, path.join(cwd, "index.html"));
    assert.equal(s.calls[0].cwd, cwd);
    assert.ok(JSON.parse(out.stdout).hookSpecificOutput);
    assert.deepEqual((await readEdits(cwd)).sessions.s1.files, [path.join(cwd, "index.html")]);
    // Without projectDir the subfolder has no LAZULI.md: silent, as installs made before --project behave.
    assert.deepEqual(await handlePostEdit(edit(sub, path.join(cwd, "index.html")), { runCheck: s.runCheck }), { exitCode: 0, stdout: "" });
  });
});

test("a CSS edit checks the local goal targets", async () => {
  const md = lazuli({ goals: [GOAL("Home", "./index.html"), GOAL("About", "about.html"), GOAL("Gone", "./missing.html"), GOAL("Remote", "https://example.com/"), GOAL("Same", "index.html")] });
  await withProject({ md }, async (cwd) => {
    const s = stub();
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "style.css")), { runCheck: s.runCheck });
    assert.deepEqual(s.calls.map((c) => c.target), ["./index.html", "about.html"]);
    assert.match(JSON.parse(out.stdout).hookSpecificOutput.additionalContext, /after editing .*style\.css/);
  });
});

test("a CSS edit skips piece and symbol goals, so the pages keep their places", async () => {
  const SIZED = (piece, target, size) => [...GOAL(piece, target), `  - Size: ${size}`];
  const md = lazuli({
    goals: [
      SIZED("Open Graph", "./og.html", "1200x630"),
      GOAL("Symbol", "./symbol.svg"),
      GOAL("Favicon", "./favicon-32.PNG"),
      GOAL("Home", "./index.html"),
      GOAL("About", "about.html"),
      GOAL("Contact", "contact.html"),
    ],
  });
  await withProject({ md }, async (cwd) => {
    for (const f of ["og.html", "symbol.svg", "favicon-32.PNG", "contact.html"]) await fs.writeFile(path.join(cwd, f), "x");
    const s = stub();
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "style.css")), { runCheck: s.runCheck });
    assert.deepEqual(s.calls.map((c) => c.target), ["./index.html", "about.html", "contact.html"]);
    assert.ok(!/skipped/.test(JSON.parse(out.stdout).hookSpecificOutput.additionalContext));
  });
});

test("an edit of a piece's HTML still runs the page check on it", async () => {
  const md = lazuli({ goals: [[...GOAL("Open Graph", "./og.html"), "  - Size: 1200x630"]] });
  await withProject({ md }, async (cwd) => {
    const file = path.join(cwd, "og.html");
    await fs.writeFile(file, "<p>og</p>");
    const s = stub();
    await handlePostEdit(edit(cwd, file), { runCheck: s.runCheck });
    assert.deepEqual(s.calls.map((c) => c.target), [file]);
  });
});

test("each target of one edit names its own report copy", async () => {
  const md = lazuli({ goals: [GOAL("Home", "./index.html"), GOAL("About", "about.html")] });
  await withProject({ md }, async (cwd) => {
    const s = stub();
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "style.css")), { runCheck: s.runCheck });
    const lines = JSON.parse(out.stdout).hookSpecificOutput.additionalContext.split("\n");
    const paths = lines.map((l) => /Full report: (.*)\.$/.exec(l)?.[1]);
    assert.deepEqual(paths, [1, 2].map((n) => path.join(cwd, ".lazuli", "reports", `hook-${n}.json`)));
    assert.equal(JSON.parse(await fs.readFile(paths[0], "utf8")).target, "./index.html");
    assert.equal(JSON.parse(await fs.readFile(paths[1], "utf8")).target, "about.html");
  });
});

test("a goal Target that cannot be read gives the systemMessage, never a throw", async () => {
  const md = lazuli({ goals: [GOAL("Bad", "file://[")] });
  await withProject({ md }, async (cwd) => {
    const s = stub();
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "style.css")), { runCheck: s.runCheck });
    assert.equal(out.exitCode, 0);
    assert.equal(s.calls.length, 0);
    assert.match(JSON.parse(out.stdout).systemMessage, /^Lazuli could not check file:\/\/\[ after this edit: .+\. The edit is not blocked\.$/);
  });
});

test("a .tsx edit with a localhost goal target runs a check", async () => {
  const md = lazuli({ goals: [GOAL("Home", "localhost:3000")] });
  await withProject({ md }, async (cwd) => {
    const s = stub();
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "src", "Page.tsx")), { runCheck: s.runCheck });
    assert.deepEqual(s.calls.map((c) => c.target), ["localhost:3000"]);
    assert.ok(out.stdout !== "");
  });
});

test("a .tsx edit with no URL target is silent", async () => {
  await withProject({}, async (cwd) => {
    const s = stub();
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "src", "Page.tsx")), { runCheck: s.runCheck });
    assert.deepEqual(out, { exitCode: 0, stdout: "" });
    assert.equal(s.calls.length, 0);
    assert.deepEqual((await readEdits(cwd)).sessions, {});
  });
});

test("a .js edit is silent", async () => {
  const md = lazuli({ goals: [GOAL("Home", "localhost:3000")] });
  await withProject({ md }, async (cwd) => {
    const s = stub();
    for (const f of ["app.js", "notes.md"]) {
      const out = await handlePostEdit(edit(cwd, path.join(cwd, f)), { runCheck: s.runCheck });
      assert.deepEqual(out, { exitCode: 0, stdout: "" });
    }
    assert.equal(s.calls.length, 0);
    assert.deepEqual((await readEdits(cwd)).sessions, {});
  });
});

test("an edit inside .lazuli is silent", async () => {
  await withProject({}, async (cwd) => {
    const s = stub();
    const out = await handlePostEdit(edit(cwd, path.join(cwd, ".lazuli", "x.html")), { runCheck: s.runCheck });
    assert.deepEqual(out, { exitCode: 0, stdout: "" });
    assert.equal(s.calls.length, 0);
  });
});

test("a Windows path with backslashes and a space is resolved", { skip: process.platform !== "win32" }, async () => {
  await withProject({ sub: "dir with space" }, async (cwd) => {
    const s = stub();
    const file = path.win32.join(cwd, "index.html");
    const out = await handlePostEdit(edit(cwd, file), { runCheck: s.runCheck });
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].target, path.resolve(file));
    assert.ok(out.stdout.includes("dir with space"));
  });
});

test("three CSS targets share one budget", async () => {
  const md = lazuli({ goals: [GOAL("A", "index.html"), GOAL("B", "about.html"), GOAL("C", "localhost:5173"), GOAL("D", "localhost:5174")] });
  await withProject({ md }, async (cwd) => {
    const calls = [];
    const started = Date.now();
    const runCheck = async (target, _cwd, capMs) => {
      calls.push({ capMs, at: Date.now() - started });
      await new Promise((r) => setTimeout(r, 40));
      return { status: 0, result: { ...RESULT(target), findings: [] }, error: null };
    };
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "style.css")), { runCheck, capMs: 1000 });
    assert.equal(calls.length, 3);
    // Each check gets only what is left of the one budget: time already spent plus its share never passes capMs.
    // (10 ms of slack: the share is computed a moment before the stub reads the clock.)
    for (const c of calls) assert.ok(c.at + c.capMs <= 1010, JSON.stringify(calls));
    for (let i = 1; i < calls.length; i++) assert.ok(calls[i].capMs < calls[i - 1].capMs, `share ${i} is what is left`);
    assert.match(JSON.parse(out.stdout).hookSpecificOutput.additionalContext, /1 more goal target was skipped/);
  });
});

test("targets the budget does not reach are named", async () => {
  const md = lazuli({ goals: [GOAL("A", "index.html"), GOAL("B", "about.html")] });
  await withProject({ md }, async (cwd) => {
    const calls = [];
    const runCheck = async (target) => {
      calls.push(target);
      await new Promise((r) => setTimeout(r, 3200));
      return { status: 0, result: { ...RESULT(target), findings: [] }, error: null };
    };
    // Caps of 100 ms and 1 s were flaky on a loaded machine: the setup before the first check could use them all.
    // The sleep stays past the cap, so the second target is never reached.
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "style.css")), { runCheck, capMs: 3000 });
    assert.deepEqual(calls, ["index.html"]);
    assert.match(JSON.parse(out.stdout).hookSpecificOutput.additionalContext, /Not checked, the time ran out: about\.html/);
  });
});

test("a check that fails to run gives a systemMessage and exit 0", async () => {
  await withProject({}, async (cwd) => {
    const file = path.join(cwd, "index.html");
    const runCheck = async () => ({ status: 2, result: null, error: "Lazuli needs Google Chrome or Microsoft Edge installed.\nmore" });
    const out = await handlePostEdit(edit(cwd, file), { runCheck });
    assert.equal(out.exitCode, 0);
    assert.deepEqual(JSON.parse(out.stdout), { systemMessage: `Lazuli could not check ${file} after this edit: Lazuli needs Google Chrome or Microsoft Edge installed. The edit is not blocked.` });
  });
});

test("no LAZULI.md is silent", async () => {
  await withProject({ md: null }, async (cwd) => {
    const s = stub();
    const out = await handlePostEdit(edit(cwd, path.join(cwd, "index.html")), { runCheck: s.runCheck });
    assert.deepEqual(out, { exitCode: 0, stdout: "" });
    assert.equal(s.calls.length, 0);
    assert.deepEqual(await handleStop({ session_id: "s1", cwd, stop_hook_active: false }), { exitCode: 0, stdout: "" });
  });
});

test("every HTML or CSS edit is recorded in edits.json", async () => {
  await withProject({}, async (cwd) => {
    const s = stub();
    await handlePostEdit(edit(cwd, path.join(cwd, "index.html")), { runCheck: s.runCheck });
    await handlePostEdit(edit(cwd, path.join(cwd, "style.css")), { runCheck: s.runCheck });
    const e = await readEdits(cwd);
    assert.deepEqual(e.sessions.s1.files, [path.join(cwd, "index.html"), path.join(cwd, "style.css")]);
  });
});

test("the summary is cut at the cap", () => {
  const findings = Array.from({ length: 200 }, (_, i) => ({ ruleId: `R${i}`, name: "Rule", level: "fail", width: 1440, message: "x".repeat(60) }));
  const text = summarizeForAgent({ target: "a.html", findings, uncheckedNorms: [], reportPath: "r.json" }, "a.html");
  assert.ok(text.length <= ADDITIONAL_CONTEXT_CAP);
  assert.ok(text.endsWith("(cut; read the full report)"));
  assert.ok(HOOK_CHECK_CAP_MS === 150000);
});

test("a norm that could not be checked is named in the summary", () => {
  const text = summarizeForAgent({ target: "a.html", findings: [], uncheckedNorms: ["A1"], reportPath: "r.json" }, "a.html");
  assert.match(text, /0 fail, 0 hint\. Not checked \(measurer failed\): A1\./);
});

test("the check child gets the time left as LAZULI_DEADLINE_MS", async () => {
  await withProject({}, async (cwd) => {
    const bin = path.join(cwd, "env bin.mjs");
    await fs.writeFile(
      bin,
      [
        'import { writeFileSync } from "node:fs";',
        'writeFileSync("deadline.txt", String(process.env.LAZULI_DEADLINE_MS));',
        'console.log(JSON.stringify({ target: process.argv[3], findings: [], uncheckedNorms: [], reportPath: "r.json" }));',
      ].join("\n"),
    );
    await handlePostEdit(edit(cwd, path.join(cwd, "index.html")), { bin, capMs: 5000 });
    const deadline = Number(await fs.readFile(path.join(cwd, "deadline.txt"), "utf8"));
    assert.ok(deadline > 0 && deadline <= 5000, String(deadline));
  });
});

// A real child that sleeps past the cap, and a grandchild of it: both are gone after the hook returns.
test("a check past the cap is stopped with its children and reported", async () => {
  await withProject({}, async (cwd) => {
    const bin = path.join(cwd, "slow bin.mjs");
    await fs.writeFile(
      bin,
      [
        'import { spawn } from "node:child_process";',
        'import { writeFileSync } from "node:fs";',
        'const kid = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });',
        'writeFileSync("pids.json", JSON.stringify([process.pid, kid.pid]));',
        "setTimeout(() => {}, 60000);",
      ].join("\n"),
    );
    const file = path.join(cwd, "index.html");
    const started = Date.now();
    // A cap of 1.5 s was flaky on a loaded machine: a cold Node child could miss it before writing pids.json.
    const out = await handlePostEdit(edit(cwd, file), { bin, capMs: 5000 });
    assert.ok(Date.now() - started < 20000);
    const msg = JSON.parse(out.stdout).systemMessage;
    // The check gets what is left of the 5 s budget after the setup, so the reported cap may read 4.9 s.
    const m = /^Lazuli could not check .*index\.html after this edit: the check ran past (\d+(?:\.\d)?) s and was stopped\. The edit is not blocked\.$/.exec(msg);
    assert.ok(m && Number(m[1]) > 0 && Number(m[1]) <= 5, msg);
    const pidsText = await fs.readFile(path.join(cwd, "pids.json"), "utf8").catch(() => null);
    assert.ok(pidsText !== null, "the slow child never wrote pids.json before the 5 s cap: the machine is too loaded for this test");
    const pids = JSON.parse(pidsText);
    const alive = (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    for (let i = 0; i < 40 && pids.some(alive); i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(pids.filter(alive), []);
  });
});

// Stop hook

const MIN = 60000;

async function approvedReview(cwd) {
  const old = new Date(Date.now() - 10 * MIN);
  await fs.utimes(path.join(cwd, "index.html"), old, old);
  const key = targetKey("./index.html", cwd);
  const captureId = "20261126T100000000Z";
  const dir = path.join(cwd, ".lazuli", "captures", key, captureId);
  await fs.mkdir(dir, { recursive: true });
  const manifest = { target: "./index.html", key, captureId, capturedAt: new Date(Date.now() - 5 * MIN).toISOString(), widths: [1440], dir: path.relative(cwd, dir), targetFile: "index.html", blind: { token: "aaaaaaaaaaaa", dir: path.join(os.tmpdir(), "lz-hooks-none"), prompt: "x", images: {} } };
  await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify(manifest));
  await appendRecord({ cwd, kind: "first-look", data: { captureId, reader: "fresh agent", answers: [{ width: 1440, about: "a", mainAction: "b", feeling: "c" }] } });
  await appendRecord({ cwd, kind: "review", data: { captureId, reviewer: "fresh agent", verdict: "approve", idea: "none", goals: [{ piece: "Home", understand: "met", feel: "met", do: "met", evidence: "seen" }], fixes: [] } });
}

// An edit recorded 20 minutes ago, before the capture, so it does not make the review stale.
async function oldEdit(cwd, sessionId = "s1") {
  await recordEdit({ cwd, sessionId, file: path.join(cwd, "index.html") });
  const file = path.join(cwd, ".lazuli", "edits.json");
  const e = JSON.parse(await fs.readFile(file, "utf8"));
  const at = new Date(Date.now() - 20 * MIN).toISOString();
  e.lastEditAt = at;
  for (const s of Object.values(e.sessions)) s.lastEditAt = at;
  await fs.writeFile(file, JSON.stringify(e));
}

const stop = (cwd, extra = {}) => handleStop({ session_id: "s1", cwd, hook_event_name: "Stop", stop_hook_active: false, ...extra });
const ITEM = "Home: no recorded check. Run capture, the first look and review-design.";

test("no edit in this session is silent", async () => {
  await withProject({ md: lazuli({ mode: "delegate" }) }, async (cwd) => {
    assert.deepEqual(await stop(cwd), { exitCode: 0, stdout: "" });
    await recordEdit({ cwd, sessionId: "other", file: "x.html" });
    assert.deepEqual(await stop(cwd), { exitCode: 0, stdout: "" });
    await recordEdit({ cwd, sessionId: "toString", file: "x.html" });
    assert.deepEqual(await stop(cwd, { session_id: "constructor" }), { exitCode: 0, stdout: "" });
  });
});

test("a passed gate is silent", async () => {
  await withProject({ md: lazuli({ mode: "delegate" }) }, async (cwd) => {
    await approvedReview(cwd);
    await oldEdit(cwd);
    assert.deepEqual(await stop(cwd), { exitCode: 0, stdout: "" });
  });
});

test("director gets a systemMessage", async () => {
  for (const mode of ["director", null]) {
    await withProject({ md: lazuli({ mode }) }, async (cwd) => {
      await recordEdit({ cwd, sessionId: "s1", file: "index.html" });
      const out = await stop(cwd);
      assert.equal(out.exitCode, 0);
      assert.deepEqual(JSON.parse(out.stdout), { systemMessage: "Lazuli effect gate (director mode) is open: Home: no recorded check. Run capture, the first look and review-design. You decide whether to deliver." });
    });
  }
});

test("delegate blocks once with the items and the off switch", async () => {
  await withProject({ md: lazuli({ mode: "delegate" }) }, async (cwd) => {
    await recordEdit({ cwd, sessionId: "s1", file: "index.html" });
    const out = await stop(cwd);
    assert.deepEqual(JSON.parse(out.stdout), {
      decision: "block",
      reason: `Lazuli effect gate (delegate mode) is open:\n- ${ITEM}\nRecord the checks (capture, first look, review-design), and review the breaks with review-design or revert them, then finish. To turn this gate off: lazuli install-hooks --remove.`,
    });
  });
});

test("delegate with stop_hook_active true does not block", async () => {
  await withProject({ md: lazuli({ mode: "delegate" }) }, async (cwd) => {
    await recordEdit({ cwd, sessionId: "s1", file: "index.html" });
    const parsed = JSON.parse((await stop(cwd, { stop_hook_active: true })).stdout);
    assert.equal(parsed.decision, undefined);
    assert.equal(parsed.systemMessage, "Lazuli effect gate (delegate mode, already asked once) is open: Home: no recorded check. Run capture, the first look and review-design. You decide whether to deliver.");
  });
});

test("a corrupt edits.json counts as edited", async () => {
  await withProject({ md: lazuli({ mode: "delegate" }) }, async (cwd) => {
    await fs.mkdir(path.join(cwd, ".lazuli"), { recursive: true });
    await fs.writeFile(path.join(cwd, ".lazuli", "edits.json"), "{not json");
    assert.equal(JSON.parse((await stop(cwd)).stdout).decision, "block");
  });
});

test("a missing session_id looks up the unknown session", async () => {
  await withProject({ md: lazuli({ mode: "delegate" }) }, async (cwd) => {
    await recordEdit({ cwd, sessionId: undefined, file: "index.html" });
    assert.equal(JSON.parse((await stop(cwd, { session_id: undefined })).stdout).decision, "block");
    assert.deepEqual(await stop(cwd), { exitCode: 0, stdout: "" });
  });
});

// A records file that is not valid JSON makes gateStatus throw RecordError (RECORD_INVALID).
async function brokenRecords(cwd) {
  const dir = path.join(cwd, ".lazuli", "records");
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${targetKey("./index.html", cwd)}.json`);
  await fs.writeFile(file, "{broken");
  return file;
}

test("an invalid records file is the item: delegate blocks once, director is told", async () => {
  await withProject({ md: lazuli({ mode: "delegate" }) }, async (cwd) => {
    await recordEdit({ cwd, sessionId: "s1", file: "index.html" });
    const file = await brokenRecords(cwd);
    const problem = `${file} is not a records file; it was left as it was.`;
    const blocked = JSON.parse((await stop(cwd)).stdout);
    assert.equal(blocked.decision, "block");
    assert.ok(blocked.reason.includes(`\n- ${problem}\n`), blocked.reason);
    assert.match(blocked.reason, /To turn this gate off: lazuli install-hooks --remove\.$/);
    const again = JSON.parse((await stop(cwd, { stop_hook_active: true })).stdout);
    assert.equal(again.decision, undefined);
    assert.ok(again.systemMessage.includes(`already asked once) is open: ${file} is not a records file`), again.systemMessage);
  });
  await withProject({ md: lazuli({ mode: "director" }) }, async (cwd) => {
    await recordEdit({ cwd, sessionId: "s1", file: "index.html" });
    await brokenRecords(cwd);
    const told = JSON.parse((await stop(cwd)).stdout);
    assert.equal(told.decision, undefined);
    assert.match(told.systemMessage, /^Lazuli effect gate \(director mode\) is open: .*is not a records file/);
  });
});

test("no goal with a Target: director is silent, delegate warns once and never blocks", async () => {
  const goals = [GOAL("Home", null)];
  await withProject({ md: lazuli({ mode: "director", goals }) }, async (cwd) => {
    await recordEdit({ cwd, sessionId: "s1", file: "index.html" });
    assert.deepEqual(await stop(cwd), { exitCode: 0, stdout: "" });
  });
  await withProject({ md: lazuli({ mode: "delegate", goals }) }, async (cwd) => {
    await recordEdit({ cwd, sessionId: "s1", file: "index.html" });
    const parsed = JSON.parse((await stop(cwd)).stdout);
    assert.equal(parsed.decision, undefined);
    assert.equal(parsed.systemMessage, 'Lazuli effect gate (delegate mode) has nothing it can check: "Home" has no Target, so Lazuli cannot check it; check it by hand. No goal has a Target, so nothing can be gated.');
    assert.deepEqual(await stop(cwd, { stop_hook_active: true }), { exitCode: 0, stdout: "" });
  });
});

// The hook leaves motion out (a recording costs 13 to 42 s against the hook budget) and content
// too (the extreme cases add a source open and six case pages per width). It keeps every other area the check
// would load, the project's learned rules included.
const ARGV_BIN = [
  'import { writeFileSync } from "node:fs";',
  'writeFileSync("argv.json", JSON.stringify(process.argv.slice(2)));',
  'console.log(JSON.stringify({ target: process.argv[3], findings: [], uncheckedNorms: [], reportPath: "r.json" }));',
].join("\n");

test("the hook check leaves motion and content out and keeps learned rules", async () => {
  const kitAreas = (await loadKit({ dirs: [KIT_RULES_DIR] })).areas.map((a) => a.area);
  assert.ok(kitAreas.includes("motion") && kitAreas.includes("content"));
  for (const learned of [false, true]) {
    await withProject({}, async (cwd) => {
      if (learned) {
        await fs.mkdir(path.join(cwd, ".lazuli", "rules"), { recursive: true });
        await fs.copyFile(new URL("./fixtures/project-rules/good/learned.yaml", import.meta.url), path.join(cwd, ".lazuli", "rules", "learned.yaml"));
      }
      const bin = path.join(cwd, "argv bin.mjs");
      await fs.writeFile(bin, ARGV_BIN);
      const file = path.join(cwd, "index.html");
      await handlePostEdit(edit(cwd, file), { bin, capMs: 30000 });
      const argv = JSON.parse(await fs.readFile(path.join(cwd, "argv.json"), "utf8"));
      // The target stays where the check reads it, and --area comes after --json.
      assert.deepEqual(argv.slice(0, 5), ["check-design", file, "--width", "1440", "--json"]);
      assert.equal(argv[5], "--area");
      const areas = argv[6].split(",");
      assert.deepEqual(areas, [...kitAreas.filter((a) => a !== "motion" && a !== "content"), ...(learned ? ["project"] : [])]);
      assert.equal(argv.length, 7);
    });
  }
});

// The post-edit check never writes the chart sheet into the project.
test("the hook check runs with the chart sheet off", async () => {
  await withProject({}, async (cwd) => {
    const bin = path.join(cwd, "env bin.mjs");
    await fs.writeFile(bin, ARGV_BIN.replace("JSON.stringify(process.argv.slice(2))", "JSON.stringify(process.env.LAZULI_SHEETS ?? null)"));
    await handlePostEdit(edit(cwd, path.join(cwd, "index.html")), { bin, capMs: 30000 });
    assert.equal(JSON.parse(await fs.readFile(path.join(cwd, "argv.json"), "utf8")), "off");
  });
});

test("a kit that cannot be loaded gives the could-not-check message and runs no check", async () => {
  const previous = process.env.LAZULI_RULES_DIR;
  process.env.LAZULI_RULES_DIR = path.join(os.tmpdir(), "lazuli-no-such-rules-folder");
  try {
    await withProject({}, async (cwd) => {
      const bin = path.join(cwd, "argv bin.mjs");
      await fs.writeFile(bin, ARGV_BIN);
      const out = await handlePostEdit(edit(cwd, path.join(cwd, "index.html")), { bin, capMs: 30000 });
      const msg = JSON.parse(out.stdout).systemMessage;
      assert.match(msg, /^Lazuli could not check .*index\.html after this edit: Rules folder not found: .*lazuli-no-such-rules-folder\. The edit is not blocked\.$/);
      assert.equal(await fs.access(path.join(cwd, "argv.json")).then(() => true, () => false), false);
    });
  } finally {
    if (previous === undefined) delete process.env.LAZULI_RULES_DIR;
    else process.env.LAZULI_RULES_DIR = previous;
  }
});

test("the hook leaves an options goal out", async () => {
  const md = lazuli({ goals: [GOAL("Options", "./options/*.html"), GOAL("Home", "./index.html")] });
  await withProject({ md }, async (cwd) => {
    await fs.mkdir(path.join(cwd, "options"), { recursive: true });
    await fs.writeFile(path.join(cwd, "options", "a.html"), "x");
    // A file literally named with a star, where the file system allows it, is still a glob, never a screen.
    await fs.writeFile(path.join(cwd, "options", "*.html"), "x").catch(() => {});
    const s = stub();
    await handlePostEdit(edit(cwd, path.join(cwd, "style.css")), { runCheck: s.runCheck });
    assert.deepEqual(s.calls.map((c) => c.target), ["./index.html"]);
  });
});

test("a declared finding is counted in the summary and never as a fail", () => {
  const findings = [{ ruleId: "UR3", name: "One focal point", level: "declared", width: 1440, message: "Declared move UC9 (x). Measured: y." }];
  const text = summarizeForAgent({ target: "a.html", findings, uncheckedNorms: [], reportPath: "r.json" }, "a.html");
  assert.ok(text.startsWith("Lazuli check-design after editing a.html: a.html at 1440 px, 0 fail, 0 hint, 1 declared."), text);
  assert.ok(!text.includes("Fails:"), text);
});

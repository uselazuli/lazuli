import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { recordFirstLook, recordReview } from "../src/commands/record-answers.mjs";
import { blindRoot, removeBlindFolder } from "../src/project/blind.mjs";
import { targetKey } from "../src/project/match.mjs";
import { MAX_TEXT_CHARS, RECORD_KINDS, appendRecord, findCapture, readRecords } from "../src/project/records.mjs";
import { action, fakeTask, stepMap } from "./helpers/task.mjs";

const blindDirs = [];
after(async () => {
  for (const d of blindDirs) {
    await fs.rm(d, { recursive: true, force: true });
  }
});

const LAZULI = [
  "# LAZULI.md",
  "",
  "## Idea",
  "",
  "A logbook of small squares.",
  "",
  "## Goals",
  "",
  "- Piece: Home",
  "  - Target: ./index.html",
  "  - Understand: a",
  "  - Feel: b",
  "  - Do: c",
  "- Piece: Pricing",
  "  - Target: ./index.html",
  "  - Understand: d",
  "  - Feel: e",
  "  - Do: f",
  "",
].join("\n");

async function project(md = LAZULI) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-records-"));
  if (md !== null) {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), md);
  }
  return cwd;
}

// A capture folder with a capture.json, as capture would leave it. No browser.
async function fakeCapture(cwd, { captureId = "20261126T100000000Z", target = "./index.html", widths = [1440, 390] } = {}) {
  const key = targetKey(target, cwd);
  const dir = path.join(cwd, ".lazuli", "captures", key, captureId);
  await fs.mkdir(dir, { recursive: true });
  const token = captureId.slice(-9, -1).padEnd(12, "a").replace(/[^0-9a-f]/g, "a");
  const blindDir = path.join(os.tmpdir(), `lz-${token}`);
  await fs.mkdir(blindDir, { recursive: true });
  blindDirs.push(blindDir);
  await fs.writeFile(path.join(blindDir, "first-look.md"), "x");
  const rel = path.relative(cwd, dir);
  await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify({ target, key, captureId, widths, dir: rel, targetFile: "index.html", blind: { token, dir: blindDir, prompt: path.join(blindDir, "first-look.md"), images: {} } }, null, 2));
  return { key, dir, blindDir, captureId };
}

const answer = (width) => ({ width, about: "a logbook", mainAction: "sign up", feeling: "calm" });
const firstLook = (captureId, widths = [1440, 390]) => ({ captureId, reader: "fresh agent", answers: widths.map(answer) });
const goal = (piece, over = {}) => ({ piece, understand: "met", feel: "met", do: "met", evidence: "the heading says it", ...over });
const review = (captureId, over = {}) => ({ captureId, reviewer: "fresh agent", verdict: "approve", idea: "shown", goals: [goal("Home"), goal("Pricing")], fixes: [], ...over });

async function write(cwd, name, data) {
  const file = path.join(cwd, name);
  await fs.writeFile(file, JSON.stringify(data));
  return file;
}

async function rejection(promise) {
  try {
    await promise;
  } catch (err) {
    assert.equal(err.code, "RECORD_INVALID");
    return err.problems;
  }
  assert.fail("expected the record to be rejected");
}

test("RECORD_KINDS has first-look, review and task", () => {
  assert.deepEqual(Object.keys(RECORD_KINDS).sort(), ["first-look", "review", "task"]);
});

test("first-look and review records keep captureId; a task record keeps taskId", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    await appendRecord({ cwd, kind: "first-look", data: firstLook(c.captureId) });
    await appendRecord({ cwd, kind: "review", data: review(c.captureId) });
    const t = await fakeTask(cwd, { maps: [stepMap(1, { url: "file:///c:/x/index.html", local: true, actions: [action("e1")] })] });
    const data = { taskId: t.taskId, piece: "Home", task: "c", tester: "fresh agent", outcome: "done", reason: null, remembered: "x", steps: [], counts: { steps: 1, hesitations: 0, scrolls: 0 } };
    await appendRecord({ cwd, kind: "task", data });
    const records = await readRecords(cwd, "./index.html");
    assert.deepEqual(records.map((r) => Object.keys(r)), [["kind", "at", "captureId", "data"], ["kind", "at", "captureId", "data"], ["kind", "at", "taskId", "data"]]);
    assert.equal(records[2].taskId, t.taskId);
    assert.deepEqual(records[2].data, data);
    // One record per task: a second is refused.
    const problems = await rejection(appendRecord({ cwd, kind: "task", data }));
    assert.ok(problems.includes(`A task record for ${t.taskId} is already stored.`), JSON.stringify(problems));
    // The locator has its own messages.
    assert.ok((await rejection(appendRecord({ cwd, kind: "task", data: { ...data, taskId: "nope" } }))).includes('No task "nope" under .lazuli/tasks. Run map-page first.'));
    assert.ok((await rejection(appendRecord({ cwd, kind: "task", data: { ...data, taskId: undefined } }))).includes("taskId is required."));
    assert.ok((await rejection(appendRecord({ cwd, kind: "review", data: { ...review(c.captureId), captureId: "nope" } }))).includes('No capture "nope" under .lazuli/captures. Run capture first.'));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a valid first look is stored and written next to the capture", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const data = firstLook(c.captureId);
    const file = await recordFirstLook({ cwd, file: await write(cwd, "fl.json", data) });
    assert.equal(file, path.join(cwd, ".lazuli", "records", `${c.key}.json`));
    const stored = JSON.parse(await fs.readFile(file, "utf8"));
    assert.equal(stored.target, "./index.html");
    assert.equal(stored.records.length, 1);
    assert.equal(stored.records[0].kind, "first-look");
    assert.equal(stored.records[0].captureId, c.captureId);
    assert.ok(!Number.isNaN(Date.parse(stored.records[0].at)));
    assert.deepEqual(stored.records[0].data, data);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(c.dir, "first-look.json"), "utf8")), data);
    assert.deepEqual(await readRecords(cwd, "./index.html"), stored.records);
    const manifest = await findCapture(cwd, c.captureId);
    assert.equal(manifest.dir, c.dir);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("record-first-look deletes the blind folder of that capture only", async () => {
  const cwd = await project();
  try {
    const a = await fakeCapture(cwd, { captureId: "20261126T100000000Z" });
    const b = await fakeCapture(cwd, { captureId: "20261126T110000000Z" });
    await recordFirstLook({ cwd, file: await write(cwd, "fl.json", firstLook(a.captureId)) });
    await assert.rejects(fs.access(a.blindDir));
    await fs.access(b.blindDir);
    await fs.rm(b.blindDir, { recursive: true, force: true });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("record-first-look leaves a folder that is not a blind folder alone", async () => {
  const cwd = await project();
  const keep = await fs.mkdtemp(path.join(os.tmpdir(), "keep-me-"));
  try {
    const c = await fakeCapture(cwd);
    await fs.rm(c.blindDir, { recursive: true, force: true });
    const file = path.join(c.dir, "capture.json");
    const saved = JSON.parse(await fs.readFile(file, "utf8"));
    saved.blind = { token: "x", dir: keep, prompt: path.join(keep, "first-look.md"), images: {} };
    await fs.writeFile(file, JSON.stringify(saved));
    await recordFirstLook({ cwd, file: await write(cwd, "fl.json", firstLook(c.captureId)) });
    await fs.access(keep);
  } finally {
    await fs.rm(keep, { recursive: true, force: true });
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a first look missing a width is rejected", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const problems = await rejection(appendRecord({ cwd, kind: "first-look", data: firstLook(c.captureId, [1440]) }));
    assert.deepEqual(problems, ["No answer for width 390."]);
    assert.deepEqual(await readRecords(cwd, "./index.html"), []);
    await assert.rejects(fs.access(path.join(c.dir, "first-look.json")));
    await fs.access(c.blindDir);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a first look with an empty field or no reader is rejected", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const data = firstLook(c.captureId);
    data.reader = " ";
    data.answers[1].feeling = "";
    const problems = await rejection(appendRecord({ cwd, kind: "first-look", data }));
    assert.deepEqual(problems, ["reader is required.", "Answer for width 390: feeling is required."]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a record for an unknown capture is rejected", async () => {
  const cwd = await project();
  try {
    const problems = await rejection(appendRecord({ cwd, kind: "first-look", data: firstLook("20990101T000000000Z") }));
    assert.match(problems[0], /No capture "20990101T000000000Z"/);
    const traversal = await rejection(appendRecord({ cwd, kind: "first-look", data: firstLook("../../x") }));
    assert.match(traversal[0], /No capture/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a review before a first look is rejected", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const problems = await rejection(appendRecord({ cwd, kind: "review", data: review(c.captureId) }));
    assert.ok(problems.includes(`Record the first look for ${c.captureId} before the review.`));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

async function withFirstLook(fn, md) {
  const cwd = await project(md);
  try {
    const c = await fakeCapture(cwd);
    await appendRecord({ cwd, kind: "first-look", data: firstLook(c.captureId) });
    return await fn(cwd, c);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("a valid review is stored", async () => {
  await withFirstLook(async (cwd, c) => {
    const file = await recordReview({ cwd, file: await write(cwd, "rv.json", review(c.captureId)) });
    const stored = JSON.parse(await fs.readFile(file, "utf8"));
    assert.deepEqual(stored.records.map((r) => r.kind), ["first-look", "review"]);
  });
});

// Puts a report.json with these findings in the capture folder, as capture copies it.
async function withReport(c, findings) {
  await fs.writeFile(path.join(c.dir, "report.json"), JSON.stringify({ target: "./index.html", findings }));
  const file = path.join(c.dir, "capture.json");
  const saved = JSON.parse(await fs.readFile(file, "utf8"));
  await fs.writeFile(file, JSON.stringify({ ...saved, report: "report.json" }));
}

test("approve is refused when the packet report has a failed norm, and the error names it", async () => {
  const { loadKit, KIT_RULES_DIR } = await import("../src/rules/load.mjs");
  const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
  const norm = kit.rules.find((r) => r.origin === "norm");
  const other = kit.rules.find((r) => r.origin !== "norm" && r.origin !== "project");
  await withFirstLook(async (cwd, c) => {
    await withReport(c, [
      { ruleId: norm.id, level: "fail", width: 1440, message: "too faint" },
      { ruleId: norm.id, level: "fail", width: 390, message: "too faint" },
      { ruleId: other.id, level: "hint", width: 1440, message: "x" },
    ]);
    const problems = await rejection(recordReview({ cwd, file: await write(cwd, "rv.json", review(c.captureId)) }));
    assert.deepEqual(problems, [`approve with a failing norm: ${norm.id} fails in the report of this capture. A norm is never waived: the verdict is fix or redo, with each norm fail in fixes.`]);
    assert.ok(!problems[0].includes(String.fromCharCode(0x2014)));
    assert.deepEqual((await readRecords(cwd, "./index.html")).map((r) => r.kind), ["first-look"]);
    // fix with the norm in fixes is accepted.
    await recordReview({ cwd, file: await write(cwd, "rv.json", review(c.captureId, { verdict: "fix", fixes: [`Fix ${norm.id}.`] })) });
    assert.deepEqual((await readRecords(cwd, "./index.html")).map((r) => r.kind), ["first-look", "review"]);
  });
});

test("approve is accepted when the report has no failed norm or cannot be read", async () => {
  const { loadKit, KIT_RULES_DIR } = await import("../src/rules/load.mjs");
  const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
  const norm = kit.rules.find((r) => r.origin === "norm");
  await withFirstLook(async (cwd, c) => {
    await withReport(c, [{ ruleId: norm.id, level: "pass", width: 1440, message: "ok" }]);
    await recordReview({ cwd, file: await write(cwd, "rv.json", review(c.captureId)) });
  });
  await withFirstLook(async (cwd, c) => {
    await withReport(c, []);
    await fs.writeFile(path.join(c.dir, "report.json"), "{ not json");
    await recordReview({ cwd, file: await write(cwd, "rv.json", review(c.captureId)) });
  });
});

test("approve with a missed goal is rejected", async () => {
  await withFirstLook(async (cwd, c) => {
    const data = review(c.captureId, { goals: [goal("Home", { feel: "missed" }), goal("Pricing")] });
    const problems = await rejection(appendRecord({ cwd, kind: "review", data }));
    assert.deepEqual(problems, ['approve with a missed goal: "Home" feel.']);
  });
});

test("a review that skips a goal or judges another piece is rejected", async () => {
  await withFirstLook(async (cwd, c) => {
    const skipped = await rejection(appendRecord({ cwd, kind: "review", data: review(c.captureId, { goals: [goal("Home")] }) }));
    assert.deepEqual(skipped, ['Goal "Pricing" is not judged.']);
    const other = await rejection(appendRecord({ cwd, kind: "review", data: review(c.captureId, { goals: [goal("Home"), goal("Pricing"), goal("Blog")] }) }));
    assert.deepEqual(other, ['"Blog" is not a goal of this page.']);
    const twice = await rejection(appendRecord({ cwd, kind: "review", data: review(c.captureId, { goals: [goal("Home"), goal("home"), goal("Pricing")] }) }));
    assert.deepEqual(twice, ['Goal "Home" is judged more than once.']);
  });
});

test("fix and redo without fixes are rejected", async () => {
  await withFirstLook(async (cwd, c) => {
    for (const verdict of ["fix", "redo"]) {
      const problems = await rejection(appendRecord({ cwd, kind: "review", data: review(c.captureId, { verdict, fixes: [] }) }));
      assert.deepEqual(problems, [`${verdict} needs at least one fix.`]);
    }
    const ok = await appendRecord({ cwd, kind: "review", data: review(c.captureId, { verdict: "fix", fixes: ["make the button larger"] }) });
    assert.equal(ok.kind, "review");
  });
});

test("evidence, levels and verdict are checked", async () => {
  await withFirstLook(async (cwd, c) => {
    const data = review(c.captureId, { verdict: "maybe", goals: [goal("Home", { evidence: "  ", do: "ok" }), goal("Pricing")] });
    const problems = await rejection(appendRecord({ cwd, kind: "review", data }));
    assert.deepEqual(problems, ["verdict must be one of redo, fix, approve, or pending with a reason when no reviewer is available.", 'Goal "Home": do must be one of met, partly, missed.', 'Goal "Home": evidence is required.']);
  });
});

test("idea none is accepted only when LAZULI.md has no idea", async () => {
  await withFirstLook(async (cwd, c) => {
    const problems = await rejection(appendRecord({ cwd, kind: "review", data: review(c.captureId, { idea: "none" }) }));
    assert.deepEqual(problems, ["idea is none, but LAZULI.md has an idea; use shown or missing."]);
  });
  await withFirstLook(async (cwd, c) => {
    const ok = await appendRecord({ cwd, kind: "review", data: review(c.captureId, { idea: "none" }) });
    assert.equal(ok.data.idea, "none");
  }, LAZULI.replace("A logbook of small squares.", ""));
});

test("records for two forms of the same target land in one file", async () => {
  const cwd = await project();
  try {
    const rel = await fakeCapture(cwd, { captureId: "20261126T100000000Z", target: "./index.html" });
    const abs = await fakeCapture(cwd, { captureId: "20261126T110000000Z", target: path.join(cwd, "index.html") });
    assert.equal(rel.key, abs.key);
    await appendRecord({ cwd, kind: "first-look", data: firstLook(rel.captureId) });
    await appendRecord({ cwd, kind: "first-look", data: firstLook(abs.captureId) });
    assert.deepEqual(await fs.readdir(path.join(cwd, ".lazuli", "records")), [`${rel.key}.json`]);
    // pathToFileURL gives file:///tmp/... on Linux; prefixing file:/// to a POSIX path gave file:////tmp/...
    const all = await readRecords(cwd, pathToFileURL(path.join(cwd, "index.html")).href);
    assert.deepEqual(all.map((r) => r.captureId), [rel.captureId, abs.captureId]);
    for (const c of [rel, abs]) {
      await fs.rm(c.blindDir, { recursive: true, force: true });
    }
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("readRecords returns [] for an unknown target", async () => {
  const cwd = await project();
  try {
    assert.deepEqual(await readRecords(cwd, "./nothing.html"), []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a records file that cannot be read is never overwritten", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const dir = path.join(cwd, ".lazuli", "records");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${c.key}.json`), "not json");
    await rejection(appendRecord({ cwd, kind: "first-look", data: firstLook(c.captureId) }));
    assert.equal(await fs.readFile(path.join(dir, `${c.key}.json`), "utf8"), "not json");
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the blind folder moves out of a temp folder that sits inside the project", async () => {
  const fallback = path.join(os.homedir(), ".lazuli-tmp");
  const existed = await fs.access(fallback).then(() => true, () => false);
  try {
    assert.equal(await blindRoot(path.dirname(os.tmpdir())), fallback);
    assert.equal(await blindRoot(path.join(os.tmpdir(), "some-project")), os.tmpdir());
  } finally {
    if (!existed) {
      await fs.rmdir(fallback).catch(() => {});
    }
  }
});

test("removeBlindFolder refuses a lz folder under a parent that is not the temp folder", async () => {
  const cwd = await project();
  try {
    const dir = path.join(cwd, "lz-0123456789ab");
    await fs.mkdir(dir);
    assert.equal(await removeBlindFolder({ token: "0123456789ab", dir }), false);
    await fs.access(dir);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("removeBlindFolder refuses a name that is not lz-<token>", async () => {
  const dir = path.join(os.tmpdir(), "lz-0123456789ab");
  blindDirs.push(dir);
  await fs.mkdir(dir, { recursive: true });
  assert.equal(await removeBlindFolder({ token: "ba9876543210", dir }), false);
  assert.equal(await removeBlindFolder({ token: "../x", dir: path.join(os.tmpdir(), "x") }), false);
  await fs.access(dir);
});

test("removeBlindFolder never follows a link named lz-<token>", async () => {
  const decoy = await fs.mkdtemp(path.join(os.tmpdir(), "decoy-"));
  const token = "fedcba987654";
  const link = path.join(os.tmpdir(), `lz-${token}`);
  blindDirs.push(link, decoy);
  try {
    await fs.writeFile(path.join(decoy, "keep.txt"), "keep");
    await fs.symlink(decoy, link, "junction");
    assert.equal(await removeBlindFolder({ token, dir: link }), false);
    assert.equal(await fs.readFile(path.join(decoy, "keep.txt"), "utf8"), "keep");
  } finally {
    await fs.rmdir(link).catch(() => fs.unlink(link).catch(() => {}));
  }
});

test("a captureId that climbs out of the captures folder finds nothing, even with a decoy there", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const decoy = path.join(cwd, ".lazuli", "x");
    await fs.mkdir(decoy, { recursive: true });
    await fs.copyFile(path.join(c.dir, "capture.json"), path.join(decoy, "capture.json"));
    assert.equal(await findCapture(cwd, "../../x"), null);
    const problems = await rejection(appendRecord({ cwd, kind: "first-look", data: firstLook("../../x") }));
    assert.match(problems[0], /No capture/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("parallel records are all kept and no lock or temp file stays", async () => {
  const cwd = await project();
  try {
    const caps = [];
    for (let i = 0; i < 6; i++) {
      caps.push(await fakeCapture(cwd, { captureId: `2026112${i}T100000000Z` }));
    }
    await Promise.all(caps.map((c) => appendRecord({ cwd, kind: "first-look", data: firstLook(c.captureId) })));
    const all = await readRecords(cwd, "./index.html");
    assert.deepEqual(all.map((r) => r.captureId).sort(), caps.map((c) => c.captureId).sort());
    assert.deepEqual(await fs.readdir(path.join(cwd, ".lazuli", "records")), [`${caps[0].key}.json`]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("only known fields are stored, widths must be whole numbers, long text is refused", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const data = { ...firstLook(c.captureId), extra: "x" };
    data.answers[0].secret = "y";
    const rec = await appendRecord({ cwd, kind: "first-look", data });
    assert.deepEqual(rec.data, firstLook(c.captureId));
    const strings = firstLook(c.captureId);
    strings.answers[0].width = "1440";
    assert.match((await rejection(appendRecord({ cwd, kind: "first-look", data: strings })))[0], /must be a whole number/);
    const long = firstLook(c.captureId);
    long.answers[0].about = "a".repeat(MAX_TEXT_CHARS + 1);
    assert.deepEqual(await rejection(appendRecord({ cwd, kind: "first-look", data: long })), [`A text is longer than ${MAX_TEXT_CHARS} characters.`]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a first look cannot be replaced once a review exists", async () => {
  await withFirstLook(async (cwd, c) => {
    await appendRecord({ cwd, kind: "review", data: review(c.captureId) });
    const problems = await rejection(appendRecord({ cwd, kind: "first-look", data: firstLook(c.captureId) }));
    assert.match(problems[0], /A review is already recorded/);
  });
});

test("a review stores the goal text and the idea it was judged against", async () => {
  await withFirstLook(async (cwd, c) => {
    const rec = await appendRecord({ cwd, kind: "review", data: review(c.captureId) });
    assert.deepEqual(rec.data.goals.map((g) => g.goalText), [{ understand: "a", feel: "b", do: "c" }, { understand: "d", feel: "e", do: "f" }]);
    assert.equal(rec.data.ideaText, "A logbook of small squares.");
  });
});

test("the record file comes from the folder of the capture, not from a key in the manifest", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const file = path.join(c.dir, "capture.json");
    const saved = JSON.parse(await fs.readFile(file, "utf8"));
    saved.key = "..-..-evil";
    await fs.writeFile(file, JSON.stringify(saved));
    await appendRecord({ cwd, kind: "first-look", data: firstLook(c.captureId) });
    assert.deepEqual(await fs.readdir(path.join(cwd, ".lazuli", "records")), [`${c.key}.json`]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a pending review needs a reason and no first look", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const problems = await rejection(appendRecord({ cwd, kind: "review", data: { captureId: c.captureId, verdict: "pending" } }));
    assert.deepEqual(problems, ["A pending review needs a reason: say who or what was missing."]);
    await appendRecord({ cwd, kind: "review", data: { captureId: c.captureId, verdict: "pending", reason: "no fresh agent in this host", reviewer: "x", idea: "shown" } });
    const records = await readRecords(cwd, "./index.html");
    assert.deepEqual(records.map((r) => r.kind), ["review"]);
    assert.deepEqual(records[0].data, { captureId: c.captureId, verdict: "pending", reason: "no fresh agent in this host" });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a pending review with goals or fixes is refused", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    const base = { captureId: c.captureId, verdict: "pending", reason: "no reviewer" };
    const withGoals = await rejection(appendRecord({ cwd, kind: "review", data: { ...base, goals: [goal("Home")] } }));
    assert.deepEqual(withGoals, ["A pending review judges no goals; leave goals out."]);
    const withFixes = await rejection(appendRecord({ cwd, kind: "review", data: { ...base, fixes: ["change it"] } }));
    assert.deepEqual(withFixes, ["A pending review lists no fixes; leave fixes out."]);
    assert.deepEqual(await readRecords(cwd, "./index.html"), []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a later real review replaces pending", async () => {
  await withFirstLook(async (cwd, c) => {
    await appendRecord({ cwd, kind: "review", data: { captureId: c.captureId, verdict: "pending", reason: "no reviewer" } });
    await appendRecord({ cwd, kind: "review", data: review(c.captureId) });
    const records = await readRecords(cwd, "./index.html");
    assert.deepEqual(records.map((r) => r.data.verdict ?? null), [null, "pending", "approve"]);
  });
});

test("a first look can still be recorded after a pending review of the same capture", async () => {
  const cwd = await project();
  try {
    const c = await fakeCapture(cwd);
    await appendRecord({ cwd, kind: "review", data: { captureId: c.captureId, verdict: "pending", reason: "no reviewer" } });
    await appendRecord({ cwd, kind: "first-look", data: firstLook(c.captureId) });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

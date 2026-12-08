import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { recordTaskStep } from "../src/commands/record-task.mjs";
import { mapPage } from "../src/commands/map-page.mjs";
import { MAX_TEXT_CHARS, readRecords, recordFilePath } from "../src/project/records.mjs";
import { action, answer, fakeTask, stepMap } from "./helpers/task.mjs";

const BIN = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));

const STOP_CONTROL = "a control on a site that is not local: the task does not click, type or submit here";
const STOP_CHECKOUT = "a checkout or payment link on a site that is not local";
const STOP_PAGE = "the page is a checkout or payment page of a site that is not local";
const LEAVES = "leaves the site";
const TARGET = "https://shop.example/";

const temps = [];
after(async () => {
  for (const d of temps) await fs.rm(d, { recursive: true, force: true });
});

async function project() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli task "));
  temps.push(cwd);
  return cwd;
}

// The home of a shop that is not local: a same-origin link, a link below the first view, a button, a
// link to another origin and a link whose href carries shell text.
const SHOP = () => [
  action("e1", { href: "https://shop.example/about" }),
  action("e2", { href: "https://shop.example/prices", firstView: false }),
  action("e3", { kind: "button", name: "Menu", act: "stop", reason: STOP_CONTROL }),
  action("e4", { href: "https://other.example/", act: "leave", reason: LEAVES }),
  action("e5", { name: "Odd $(rm -rf x)", href: "https://shop.example/$(touch pwned)", firstView: false }),
];

async function shopTask(cwd, over = {}) {
  return fakeTask(cwd, { target: TARGET, maps: [stepMap(1, { url: TARGET, actions: SHOP() })], ...over });
}

const send = async (cwd, data, name = "answer.json") => {
  const file = path.join(cwd, name);
  await fs.writeFile(file, JSON.stringify(data));
  return recordTaskStep({ cwd, file });
};

const readJson = async (file) => JSON.parse(await fs.readFile(file, "utf8"));

async function refused(promise, phrase) {
  let problems;
  await assert.rejects(promise, (err) => {
    assert.equal(err.code, "RECORD_INVALID", String(err?.stack ?? err));
    problems = err.problems;
    return true;
  });
  assert.ok(problems.some((p) => p.includes(phrase)), JSON.stringify(problems));
  return problems;
}

// ---- answers out of order (Review Focus 5) ----

test("an answer for a step never mapped is refused naming the step", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  await refused(send(cwd, answer(t.taskId, 2)), `Step 2 of task ${t.taskId} was never mapped; the last mapped step is 1.`);
  assert.deepEqual((await readJson(t.file)).answers, []);
});

test("a second answer for the same step is refused naming the step", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const r = await send(cwd, answer(t.taskId, 1, { chose: "e1" }));
  assert.equal(r.closed, null);
  await refused(send(cwd, answer(t.taskId, 1, { chose: "e2" })), `Step 1 of task ${t.taskId} already has an answer.`);
  const saved = await readJson(t.file);
  assert.equal(saved.answers.length, 1);
  assert.equal(saved.answers[0].chose, "e1");
});

test("a chose id not in the step's map is refused naming the step", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  await refused(send(cwd, answer(t.taskId, 1, { chose: "e99" })), 'Step 1: chose "e99" is not in the map of step 1.');
  assert.deepEqual((await readJson(t.file)).answers, []);
});

test("a considered id not in the step's map is refused naming the step", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  await refused(send(cwd, answer(t.taskId, 1, { considered: ["e2", "e42"] })), 'Step 1: considered "e42" is not in the map of step 1.');
});

test("map-page on a closed task is refused naming the step", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  await send(cwd, answer(t.taskId, 1, { chose: "e3" }));
  const noBrowserUse = new Proxy({}, { get: () => { throw new Error("the browser was used"); } });
  await assert.rejects(mapPage({ task: t.taskId, cwd, browser: noBrowserUse }), (err) => {
    assert.equal(err.code, "TASK_INPUT");
    assert.ok(err.problems.some((p) => p.includes(`Task ${t.taskId} is closed (stopped) after step 1`)), JSON.stringify(err.problems));
    return true;
  });
  // And record-task takes no more answers for it.
  await refused(send(cwd, answer(t.taskId, 2)), `Task ${t.taskId} is closed (stopped) after step 1`);
});

test("every field is checked before anything is written, one line per problem", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const problems = await refused(send(cwd, answer(t.taskId, 1, { tester: "", why: 3, chose: null, considered: "e1", hesitated: "yes", outcome: "maybe" })), "Step 1: tester is required.");
  for (const p of ["Step 1: why is required.", "Step 1: considered must be a list of ids of the map of step 1.", "Step 1: hesitated must be true or false.", "Step 1: outcome must be one of continue, done, stuck."]) {
    assert.ok(problems.includes(p), `${p} in ${JSON.stringify(problems)}`);
  }
  await refused(send(cwd, answer(t.taskId, 1, { chose: null })), "Step 1: chose is null, which only a done or stuck outcome allows.");
  await refused(send(cwd, answer(t.taskId, 1, { hesitated: true, hesitation: "" })), "Step 1: hesitation is required when hesitated is true.");
  await refused(send(cwd, answer(t.taskId, 1, { outcome: "done", remembered: "" })), "Step 1: remembered is required when the outcome is done.");
  await refused(send(cwd, answer(t.taskId, 1, { why: "x".repeat(MAX_TEXT_CHARS + 1) })), `Step 1: a text is longer than ${MAX_TEXT_CHARS} characters.`);
  assert.deepEqual((await readJson(t.file)).answers, []);
  await assert.rejects(fs.access(recordFilePath(cwd, t.key)), { code: "ENOENT" });
});

test("a task id that is not a plain name is refused", async () => {
  const cwd = await project();
  await shopTask(cwd);
  await refused(send(cwd, answer("..\\x", 1)), 'No task "..\\x" under .lazuli/tasks. Run map-page first.');
  await refused(send(cwd, answer(undefined, 1)), "taskId is required.");
});

// ---- the walk on a site that is not local (Review Focus 3) ----

test("a stop action on a site that is not local closes as stopped with no next step", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const r = await send(cwd, answer(t.taskId, 1, { chose: "e3" }));
  assert.deepEqual(r.closed, { outcome: "stopped", reason: STOP_CONTROL });
  assert.equal(r.next, null);
  assert.equal(r.path, recordFilePath(cwd, t.key));
  const saved = await readJson(t.file);
  assert.equal(saved.closed.outcome, "stopped");
  assert.equal(saved.closed.reason, STOP_CONTROL);
  assert.equal(saved.answers.length, 1);

  // A link to another origin closes as left; the CLI never says whether leaving finished the task.
  const cwd2 = await project();
  const t2 = await shopTask(cwd2);
  const left = await send(cwd2, answer(t2.taskId, 1, { chose: "e4" }));
  assert.deepEqual(left.closed, { outcome: "left", reason: LEAVES });
  assert.equal(left.next, null);
  assert.ok(left.summary.startsWith('Task "send a message" left after 1 step;'), left.summary);
});

test("a follow to a checkout of a site that is not local closes as stopped at record time", async () => {
  const cwd = await project();
  // Written by hand: map-page itself never marks such a link follow.
  const t = await fakeTask(cwd, { target: TARGET, maps: [stepMap(1, { url: TARGET, actions: [action("e1", { href: "https://shop.example/checkout" })] })] });
  const r = await send(cwd, answer(t.taskId, 1));
  assert.deepEqual(r.closed, { outcome: "stopped", reason: STOP_CHECKOUT });
  assert.equal(r.next, null);
});

test("a step that landed on a stop page closes as stopped without the tester's choice", async () => {
  const cwd = await project();
  const page = stepMap(2, { url: "https://shop.example/checkout", target: "https://shop.example/about", stopPage: true, notes: [`Every action is stop: ${STOP_PAGE}.`] });
  const t = await fakeTask(cwd, { target: TARGET, maps: [stepMap(1, { url: TARGET, actions: SHOP() }), page], answers: [answer("20261126T100000000Z", 1)] });
  const r = await send(cwd, { taskId: t.taskId, step: 2 });
  assert.deepEqual(r.closed, { outcome: "stopped", reason: STOP_PAGE });
  assert.equal(r.next, null);
  assert.ok(r.summary.startsWith('Task "send a message" stopped after 2 steps;'), r.summary);
  // A done answer on such a page closes as stopped too: the page itself ends the walk.
  const cwd2 = await project();
  const t2 = await fakeTask(cwd2, { target: TARGET, maps: [stepMap(1, { url: TARGET, actions: [action("e1", { act: "stop", reason: STOP_PAGE })], stopPage: true })] });
  const r2 = await send(cwd2, answer(t2.taskId, 1, { outcome: "done", remembered: "the price" }));
  assert.deepEqual(r2.closed, { outcome: "stopped", reason: STOP_PAGE });
});

test("the tester's done or stuck closes as itself, even on a stop or leave choice", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const r = await send(cwd, answer(t.taskId, 1, { chose: "e3", outcome: "stuck", remembered: "a menu that does nothing" }));
  assert.deepEqual(r.closed, { outcome: "stuck", reason: null });
  const cwd2 = await project();
  const t2 = await shopTask(cwd2);
  const r2 = await send(cwd2, answer(t2.taskId, 1, { chose: null, outcome: "done", remembered: "the price was on the first screen" }));
  assert.deepEqual(r2.closed, { outcome: "done", reason: null });
  assert.ok(r2.summary.endsWith('remembered: "the price was on the first screen".'), r2.summary);
});

// ---- next steps ----

test("a follow action prints the next map-page line", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const r = await send(cwd, answer(t.taskId, 1, { chose: "e1" }));
  assert.equal(r.closed, null);
  assert.equal(r.summary, null);
  assert.equal(r.path, null);
  assert.equal(r.next, `map-page --task ${t.taskId}`);
  const saved = await readJson(t.file);
  assert.equal(saved.closed, null);
  assert.deepEqual(saved.answers, [{ taskId: t.taskId, step: 1, tester: "fresh agent", chose: "e1", considered: [], hesitated: false, hesitation: "", why: "it looked like the way", outcome: "continue", remembered: "" }]);
  await assert.rejects(fs.access(recordFilePath(cwd, t.key)), { code: "ENOENT" });
});

test("an href or a name with shell text never appears in a printed line", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const r = await send(cwd, answer(t.taskId, 1, { chose: "e5" }));
  assert.equal(r.next, `map-page --task ${t.taskId}`);
  assert.ok(!r.next.includes("$("));
});

test("a local act prints the act-in-your-own-browser line", async () => {
  const cwd = await project();
  const local = "file:///c:/site/index.html";
  const t = await fakeTask(cwd, { target: "./index.html", maps: [stepMap(1, { url: local, local: true, actions: [action("e1", { kind: "button", name: "Open  the\nmenu", act: "act" })] })] });
  const r = await send(cwd, answer(t.taskId, 1));
  assert.equal(r.closed, null);
  assert.equal(r.next, `"Open the menu" (e1) is a button on a local page: act on it in your own browser on the local app, or open the screen it leads to by its own URL, then run map-page <url> --task ${t.taskId}.`);
});

// ---- counts and the record ----

test("the summary counts steps, hesitations and scrolls from the maps, not from the answer", async () => {
  const cwd = await project();
  const second = stepMap(2, { url: "https://shop.example/prices", actions: [action("e1", { href: "https://shop.example/a" }), action("e2", { href: "https://shop.example/b", firstView: false }), action("e3", { href: "https://shop.example/c", firstView: false })] });
  // Step 1 chose e2, which is below the first view; the answer's own counts are ignored.
  const t = await fakeTask(cwd, { target: TARGET, maps: [stepMap(1, { url: TARGET, actions: SHOP() }), second], answers: [answer("20261126T100000000Z", 1, { chose: "e2", hesitated: true, hesitation: "two links said prices" })] });
  const r = await send(cwd, answer(t.taskId, 2, { chose: "e3", outcome: "done", remembered: "the plans table", hesitated: true, hesitation: "the  table\nwas long", scrolled: false, counts: { steps: 9, scrolls: 0 } }));
  assert.equal(r.summary, 'Task "send a message" done after 2 steps; 2 hesitations (step 1: "two links said prices"; step 2: "the table was long"); choices in the first view per step: 3, 1; remembered: "the plans table".');
  const records = await readRecords(cwd, TARGET);
  assert.equal(records.length, 1);
  const data = records[0].data;
  assert.deepEqual(data.counts, { steps: 2, hesitations: 2, scrolls: 2 });
  assert.deepEqual(data.steps.map((s) => [s.step, s.target, s.offered, s.total, s.chose, s.chosenName, s.scrolled]), [
    [1, TARGET, 3, 5, "e2", "e2", true],
    [2, "https://shop.example/prices", 1, 3, "e3", "e3", true],
  ]);
});

test("no hesitation and nothing remembered are said plainly", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const r = await send(cwd, answer(t.taskId, 1, { chose: "e3" }));
  assert.equal(r.summary, 'Task "send a message" stopped after 1 step; 0 hesitations; choices in the first view per step: 3; remembered: nothing.');
});

test("a closed task writes one task record", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  await send(cwd, answer(t.taskId, 1, { chose: "e1", considered: ["e2"] }));
  const r = await send(cwd, { ...answer(t.taskId, 1), step: 1 }).catch((e) => e);
  assert.equal(r.code, "RECORD_INVALID");
  // Map step 2 by hand and close it.
  const second = stepMap(2, { url: "https://shop.example/about", target: "https://shop.example/about", actions: [action("e1", { kind: "button", act: "stop", reason: STOP_CONTROL })] });
  await fs.writeFile(path.join(t.dir, "step-2.json"), JSON.stringify(second));
  const saved = await readJson(t.file);
  await fs.writeFile(t.file, JSON.stringify({ ...saved, steps: [...saved.steps, { n: 2, target: "https://shop.example/about", url: second.url, local: false, map: "step-2.json" }] }));
  await send(cwd, answer(t.taskId, 2, { chose: "e1", tester: "a second voice" }));
  const records = await readRecords(cwd, TARGET);
  assert.equal(records.length, 1);
  assert.equal(records[0].kind, "task");
  assert.equal(records[0].taskId, t.taskId);
  assert.equal(typeof records[0].at, "string");
  assert.deepEqual(Object.keys(records[0].data), ["taskId", "piece", "task", "tester", "outcome", "reason", "remembered", "steps", "counts"]);
  assert.equal(records[0].data.tester, "a second voice");
  assert.equal(records[0].data.piece, "Home");
  assert.deepEqual(records[0].data.steps[0], { step: 1, target: TARGET, offered: 3, total: 5, chose: "e1", chosenName: "e1", scrolled: false, considered: ["e2"], hesitated: false, hesitation: "", why: "it looked like the way" });
  const file = await readJson(recordFilePath(cwd, t.key));
  assert.equal(file.target, TARGET);
});

test("a failed record append leaves the task open and the same answer can be sent again", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const records = recordFilePath(cwd, t.key);
  await fs.mkdir(path.dirname(records), { recursive: true });
  await fs.writeFile(records, '{"not": "records"}');
  const data = answer(t.taskId, 1, { chose: "e3" });
  await refused(send(cwd, data), "is not a records file");
  const open = await readJson(t.file);
  assert.equal(open.closed, null);
  assert.deepEqual(open.answers, []);
  await fs.rm(records);
  const r = await send(cwd, data);
  assert.equal(r.closed.outcome, "stopped");
  assert.equal((await readRecords(cwd, TARGET)).length, 1);
});

test("a record already written for an open task closes it without a second record", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const data = answer(t.taskId, 1, { chose: "e3" });
  await send(cwd, data);
  // As if the run stopped between the record and task.json: reopen the task.
  const saved = await readJson(t.file);
  await fs.writeFile(t.file, JSON.stringify({ ...saved, answers: [], closed: null }));
  const r = await send(cwd, data);
  assert.equal(r.closed.outcome, "stopped");
  assert.equal((await readRecords(cwd, TARGET)).length, 1);
  assert.equal((await readJson(t.file)).closed.outcome, "stopped");
});

test("a followed link longer than the record text limit is clipped, so the task closes; a retry stays one record", async () => {
  const cwd = await project();
  const long = `https://shop.example/search?q=${"x".repeat(MAX_TEXT_CHARS + 100)}`;
  const longName = `Name ${"n".repeat(MAX_TEXT_CHARS + 100)}`;
  const second = stepMap(2, { url: long, target: long, actions: [action("e1", { kind: "button", name: longName, act: "stop", reason: STOP_CONTROL })] });
  const t = await fakeTask(cwd, { target: TARGET, maps: [stepMap(1, { url: TARGET, actions: [action("e1", { href: long })] }), second], answers: [answer("20261126T100000000Z", 1)] });
  const data = answer(t.taskId, 2, { chose: "e1" });
  const r = await send(cwd, data);
  assert.equal(r.closed.outcome, "stopped");
  const records = await readRecords(cwd, TARGET);
  assert.equal(records.length, 1);
  const [one, two] = records[0].data.steps;
  assert.equal(one.target, TARGET);
  assert.equal(two.target.length, MAX_TEXT_CHARS);
  assert.ok(two.target.endsWith(" [clipped]") && two.target.startsWith("https://shop.example/search?q=xxx"), two.target.slice(-40));
  assert.equal(two.chosenName.length, MAX_TEXT_CHARS);
  assert.ok(two.chosenName.endsWith(" [clipped]"));
  // A retry after a stop between the record and task.json closes it without a second record.
  const saved = await readJson(t.file);
  await fs.writeFile(t.file, JSON.stringify({ ...saved, answers: saved.answers.slice(0, 1), closed: null }));
  assert.equal((await send(cwd, data)).closed.outcome, "stopped");
  assert.equal((await readRecords(cwd, TARGET)).length, 1);
});

test("a Do line longer than the record text limit is clipped, so the task closes", async () => {
  const cwd = await project();
  const long = `book ${"x".repeat(2100)}`;
  const t = await shopTask(cwd, { task: long, piece: `Home ${"p".repeat(2100)}` });
  const r = await send(cwd, answer(t.taskId, 1, { chose: "e3" }));
  assert.equal(r.closed.outcome, "stopped");
  const [rec] = await readRecords(cwd, TARGET);
  assert.equal(rec.data.task.length, MAX_TEXT_CHARS);
  assert.ok(rec.data.task.endsWith(" [clipped]"));
  assert.equal(rec.data.piece.length, MAX_TEXT_CHARS);
  assert.ok(rec.data.piece.endsWith(" [clipped]"));
});

test("an act on a map that is not local closes as stopped, never prints the act line", async () => {
  const cwd = await project();
  // Written by hand: map-page never marks a control act on a page that is not local.
  const t = await fakeTask(cwd, { target: TARGET, maps: [stepMap(1, { url: TARGET, actions: [action("e1", { kind: "button", name: "Open", act: "act" })] })] });
  const r = await send(cwd, answer(t.taskId, 1));
  assert.deepEqual(r.closed, { outcome: "stopped", reason: STOP_CONTROL });
  assert.equal(r.next, null);
});

test("a stop page closed with a bare answer takes the tester from the latest answer that has one", async () => {
  const cwd = await project();
  const page = stepMap(2, { url: "https://shop.example/checkout", target: "https://shop.example/about", stopPage: true, notes: [`Every action is stop: ${STOP_PAGE}.`] });
  const t = await fakeTask(cwd, { target: TARGET, maps: [stepMap(1, { url: TARGET, actions: SHOP() }), page], answers: [answer("20261126T100000000Z", 1, { tester: "a woman of 40 on a phone" })] });
  await send(cwd, { taskId: t.taskId, step: 2 });
  const [rec] = await readRecords(cwd, TARGET);
  assert.equal(rec.data.tester, "a woman of 40 on a phone");
});

test("a retry with another answer after a stop between the record and task.json reports the stored record", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  await send(cwd, answer(t.taskId, 1, { chose: "e3" }));
  const saved = await readJson(t.file);
  await fs.writeFile(t.file, JSON.stringify({ ...saved, answers: [], closed: null }));
  const r = await send(cwd, answer(t.taskId, 1, { chose: null, outcome: "done", remembered: "the price" }));
  assert.deepEqual(r.closed, { outcome: "stopped", reason: STOP_CONTROL });
  assert.ok(r.summary.startsWith('Task "send a message" stopped after 1 step;'), r.summary);
  assert.equal((await readJson(t.file)).closed.outcome, "stopped");
  assert.equal((await readRecords(cwd, TARGET)).length, 1);
});

// ---- CLI ----

test("record-task prints the summary or the next line, and exits 2 on a refused answer", async () => {
  const cwd = await project();
  const t = await shopTask(cwd);
  const run = (data) => {
    const file = path.join(cwd, "a.json");
    return fs.writeFile(file, JSON.stringify(data)).then(() => spawnSync(process.execPath, [BIN, "record-task", "--file", "a.json"], { encoding: "utf8", cwd }));
  };
  const bad = await run(answer(t.taskId, 1, { chose: "e99" }));
  assert.equal(bad.status, 2);
  assert.ok(bad.stderr.includes('Step 1: chose "e99" is not in the map of step 1.'), bad.stderr);
  const next = await run(answer(t.taskId, 1, { chose: "e5" }));
  assert.equal(next.status, 0, next.stderr);
  assert.equal(next.stdout.trim(), `map-page --task ${t.taskId}`);
  assert.ok(!next.stdout.includes("$("));
  const missing = spawnSync(process.execPath, [BIN, "record-task"], { encoding: "utf8", cwd });
  assert.equal(missing.status, 2);
  assert.ok(missing.stderr.includes("--file is required."));
});

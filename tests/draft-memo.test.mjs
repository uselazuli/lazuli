import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { draftMemo } from "../src/commands/draft-memo.mjs";
import { targetKey } from "../src/project/match.mjs";
import { appendRecord, readRecords } from "../src/project/records.mjs";
import { checkGoals } from "../src/commands/check-goals.mjs";
import { action, fakeTask, stepMap } from "./helpers/task.mjs";

const MIN = 60000;
const DASH = String.fromCharCode(0x2014);

function lazuli({ goals, breaks = [], decisions = [], idea = "A dune that turns into a door." }) {
  const goal = (piece, target) => [`- Piece: ${piece}`, ...(target ? [`  - Target: ${target}`] : []), "  - Understand: what it sells", "  - Feel: calm", "  - Do: ask for a quote"];
  const brk = (b) => [`- Rule: ${b.rule}`, `  - Piece: ${b.piece}`, `  - Effect: ${b.effect ?? "e"}`, `  - Check: ${b.check ?? "c"}`, `  - Status: ${b.status}`];
  const dec = (d) => [`- Decision: ${d.decision}`, `  - Piece: ${d.piece}`, "  - Goal: ask for a quote", `  - Rule: ${d.rule}`, "  - Measure: contrast 7:1"];
  return [
    "# LAZULI.md",
    "",
    "## Idea",
    "",
    idea,
    "",
    "## Goals",
    "",
    ...(goals ?? [goal("Home", "./index.html")]).flat(),
    "",
    "## Breaks",
    "",
    ...breaks.flatMap(brk),
    "",
    "## Decisions",
    "",
    ...decisions.flatMap(dec),
    "",
  ].join("\n");
}

const goal = (piece, target) => [`- Piece: ${piece}`, ...(target ? [`  - Target: ${target}`] : []), "  - Understand: what it sells", "  - Feel: calm", "  - Do: ask for a quote"];

async function withProject(md, fn) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-memo-"));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), md);
    await fs.writeFile(path.join(cwd, "index.html"), "<p>x</p>");
    const old = new Date(Date.now() - 10 * MIN);
    await fs.utimes(path.join(cwd, "index.html"), old, old);
    await fn(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

async function fakeCapture(cwd, { captureId = "20261126T100000000Z", target = "./index.html", widths = [1440] } = {}) {
  const key = targetKey(target, cwd);
  const dir = path.join(cwd, ".lazuli", "captures", key, captureId);
  await fs.mkdir(dir, { recursive: true });
  const manifest = { target, key, captureId, capturedAt: new Date(Date.now() - 5 * MIN).toISOString(), widths, dir: path.relative(cwd, dir), targetFile: "index.html", blind: { token: "aaaaaaaaaaaa", dir: path.join(os.tmpdir(), "lz-memo-none"), prompt: "x", images: {} } };
  await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify(manifest));
  return manifest;
}

const lvl = (piece, over = {}) => ({ piece, understand: "met", feel: "met", do: "met", evidence: "seen", ...over });

async function review(cwd, captureId, { goals = [lvl("Home")], answers } = {}) {
  await appendRecord({ cwd, kind: "first-look", data: { captureId, reader: "fresh agent", answers: answers ?? [{ width: 1440, about: "a quote desk", mainAction: "ask for a quote", feeling: "calm" }] } });
  return appendRecord({ cwd, kind: "review", data: { captureId, reviewer: "fresh agent", verdict: "approve", idea: "shown", goals, fixes: [] } });
}

test("a decision is printed with its rule name and measure", async () => {
  await withProject(lazuli({ decisions: [{ decision: "One blue button", piece: "Home", rule: "pa4 followed" }] }), async (cwd) => {
    const { text, gaps } = await draftMemo({ cwd });
    assert.match(text, /^# Decisions\n\nIdea: A dune that turns into a door\.\n/);
    assert.match(text, /\n## Home\n\nGoal: understand what it sells; feel calm; do ask for a quote\nRecorded check: not-checked\n/);
    assert.match(text, /\n### One blue button\nLogged by the builder \(not checked by the reviewer\):\nGoal: ask for a quote\nRule: PA4 \(One pure color per screen\) followed\nMeasure: contrast 7:1\n/);
    assert.deepEqual(gaps, ["Home: the effect is not-checked, not met."]);
    assert.ok(!text.includes(DASH));
  });
});

test("a kept break becomes a decision and a reverted one is listed as undone", async () => {
  const md = lazuli({
    breaks: [
      { rule: "PA4", piece: "Home", effect: "The blue carries the brand.", check: "Asked three people.", status: "kept" },
      { rule: "PA5", piece: "Home", effect: "It felt cold.", status: "reverted" },
      { rule: "PA5", piece: "Other", effect: "elsewhere", status: "kept" },
    ],
    decisions: [{ decision: "Broke the pure color", piece: "Home", rule: "PA4 broken" }],
  });
  await withProject(md, async (cwd) => {
    const { text, gaps } = await draftMemo({ cwd });
    assert.match(text, /### Broke the pure color\nLogged by the builder \(not checked by the reviewer\):\nGoal: ask for a quote\nRule: PA4 \(One pure color per screen\) broken\n/);
    assert.match(text, /### Rule broken on purpose: PA4 \(One pure color per screen\)\nLogged by the builder \(not checked by the reviewer\):\nEffect: The blue carries the brand\.\nCheck: Asked three people\.\n/);
    assert.match(text, /\nLogged by the builder \(not checked by the reviewer\):\nTried and undone: PA5 \(One undertone, warm or cool\), It felt cold\.\n/);
    assert.ok(!text.includes("elsewhere"));
    assert.ok(!gaps.some((g) => g.includes("Broke the pure color")));
  });
});

test("an unknown rule id is a gap, not a decision", async () => {
  await withProject(lazuli({ decisions: [{ decision: "Ghost rule", piece: "Home", rule: "ZZ99 followed" }] }), async (cwd) => {
    const { text, gaps } = await draftMemo({ cwd });
    assert.ok(gaps.includes('Decision "Ghost rule": unknown rule ZZ99.'), gaps.join("|"));
    assert.ok(!text.includes("### Ghost rule"));
    assert.ok(!/^### /m.test(text));
    assert.match(text, /\n## Gaps\n\n- Decision "Ghost rule": unknown rule ZZ99\.\n/);
  });
});

test("broken without a kept break is a gap", async () => {
  const md = lazuli({ breaks: [{ rule: "PA4", piece: "Home", status: "trying" }], decisions: [{ decision: "Dropped it", piece: "Home", rule: "PA4 broken" }] });
  await withProject(md, async (cwd) => {
    const { text, gaps } = await draftMemo({ cwd });
    assert.ok(gaps.includes('Decision "Dropped it": PA4 is marked broken but no kept break for PA4 on Home is logged.'), gaps.join("|"));
    assert.ok(!text.includes("### Dropped it"));
  });
});

test("a decision on a piece that is not a goal is a gap", async () => {
  await withProject(lazuli({ decisions: [{ decision: "Lost", piece: "Nowhere", rule: "PA4 followed" }] }), async (cwd) => {
    const { text, gaps } = await draftMemo({ cwd });
    assert.ok(gaps.includes('Decision "Lost": "Nowhere" is not a goal.'), gaps.join("|"));
    assert.ok(!text.includes("### Lost"));
  });
});

test("a goal with no decision and a goal not met are gaps", async () => {
  await withProject(lazuli({ goals: [goal("Home", "./index.html"), goal("Footer")] }), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId, { goals: [lvl("Home", { feel: "partly" })] });
    const { gaps, text } = await draftMemo({ cwd });
    assert.deepEqual(gaps, ["Home: no decision is logged.", "Home: the effect is partly, not met.", "Footer: no decision is logged.", "Footer: the effect is no-target, not met."]);
    assert.match(text, /Recorded check: partly, review approve by fresh agent on \d{4}-\d{2}-\d{2}\n/);
    assert.match(text, /\n- Home: no decision is logged\.\n/);
  });
});

test("a met goal with a decision has no gaps", async () => {
  await withProject(lazuli({ decisions: [{ decision: "One blue button", piece: "Home", rule: "PA4 followed" }] }), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const { gaps, text } = await draftMemo({ cwd });
    assert.deepEqual(gaps, []);
    assert.ok(text.endsWith("\n## Gaps\n\nNone.\n"), text);
  });
});

test("the first look tied to the latest review is quoted", async () => {
  await withProject(lazuli({}), async (cwd) => {
    const old = await fakeCapture(cwd, { captureId: "20261126T090000000Z" });
    await review(cwd, old.captureId, { answers: [{ width: 1440, about: "OLD ABOUT", mainAction: "x", feeling: "y" }] });
    const c = await fakeCapture(cwd, { captureId: "20261126T100000000Z", widths: [1440, 390] });
    await review(cwd, c.captureId, {
      answers: [
        { width: 390, about: "a quote desk on a phone", mainAction: "tap the button", feeling: "calm" },
        { width: 1440, about: "a quote desk", mainAction: "ask for a quote", feeling: "calm" },
      ],
    });
    const { text } = await draftMemo({ cwd });
    const narrow = text.indexOf("First look (fresh agent, 390 px): about a quote desk on a phone; main action tap the button; feeling calm");
    const wide = text.indexOf("First look (fresh agent, 1440 px): about a quote desk; main action ask for a quote; feeling calm");
    assert.ok(narrow > 0 && wide > narrow, text);
    assert.ok(!text.includes("OLD ABOUT"));
  });
});

test("a target keeps only its own goals", async () => {
  await withProject(lazuli({ goals: [goal("Home", "./index.html"), goal("Footer", "./footer.html")] }), async (cwd) => {
    const { text } = await draftMemo({ cwd, target: "./index.html" });
    assert.ok(text.includes("## Home"));
    assert.ok(!text.includes("## Footer"));
  });
});

test("same inputs give the same text whatever the clock says", async (t) => {
  const md = lazuli({ breaks: [{ rule: "PA4", piece: "Home", status: "kept" }], decisions: [{ decision: "One blue button", piece: "Home", rule: "PA4 followed" }] });
  await withProject(md, async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-26T12:00:00Z") });
    const a = await draftMemo({ cwd });
    t.mock.timers.setTime(new Date("2031-01-01T00:00:00Z").getTime());
    const b = await draftMemo({ cwd });
    t.mock.timers.reset();
    assert.deepEqual(a, b);
  });
});

test("a stale review and a goal never checked give their gaps", async () => {
  await withProject(lazuli({ goals: [goal("Home", "./index.html"), goal("About", "./about.html")] }), async (cwd) => {
    await fs.writeFile(path.join(cwd, "about.html"), "<p>y</p>");
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const later = new Date(Date.now() - 1 * MIN);
    await fs.utimes(path.join(cwd, "index.html"), later, later);
    const { gaps } = await draftMemo({ cwd });
    assert.ok(gaps.includes("Home: the effect is stale, not met."), gaps.join("|"));
    assert.ok(gaps.includes("About: the effect is not-checked, not met."), gaps.join("|"));
  });
});

test("a decision with two problems lists both", async () => {
  await withProject(lazuli({ decisions: [{ decision: "Twice wrong", piece: "Nowhere", rule: "ZZ99 broken" }] }), async (cwd) => {
    const { gaps, text } = await draftMemo({ cwd });
    assert.ok(gaps.includes('Decision "Twice wrong": "Nowhere" is not a goal.'));
    assert.ok(gaps.includes('Decision "Twice wrong": unknown rule ZZ99.'));
    assert.ok(gaps.includes('Decision "Twice wrong": ZZ99 is marked broken but no kept break for ZZ99 on Nowhere is logged.'));
    assert.ok(!text.includes("### Twice wrong"));
  });
});

test("a break with an unknown rule id is a gap and has no block", async () => {
  const md = lazuli({ breaks: [{ rule: "ZZ99", piece: "Home", effect: "ghost effect", status: "kept" }, { rule: "ZZ98", piece: "Home", effect: "ghost undone", status: "reverted" }] });
  await withProject(md, async (cwd) => {
    const { gaps, text } = await draftMemo({ cwd });
    assert.ok(gaps.includes('Break "ZZ99" on Home: unknown rule.'), gaps.join("|"));
    assert.ok(gaps.includes('Break "ZZ98" on Home: unknown rule.'), gaps.join("|"));
    assert.ok(!text.includes("ghost effect") && !text.includes("ghost undone") && !text.includes("rule not found"));
  });
});

test("a review with no first look is a gap", async () => {
  await withProject(lazuli({}), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const file = path.join(cwd, ".lazuli", "records", `${c.key}.json`);
    const data = JSON.parse(await fs.readFile(file, "utf8"));
    data.records = data.records.filter((r) => r.kind !== "first-look");
    await fs.writeFile(file, JSON.stringify(data));
    const { gaps } = await draftMemo({ cwd });
    assert.ok(gaps.includes("Home: No first look recorded for the reviewed capture."), gaps.join("|"));
  });
});

test("two goals with the same piece print its decisions once", async () => {
  const md = lazuli({ goals: [goal("Home", "./index.html"), goal("Home", "./index.html?b=1")], decisions: [{ decision: "One blue button", piece: "Home", rule: "PA4 followed" }] });
  await withProject(md, async (cwd) => {
    const { text } = await draftMemo({ cwd });
    assert.equal(text.split("### One blue button").length, 2);
  });
});

test("a target that matches no goal is a gap", async () => {
  await withProject(lazuli({}), async (cwd) => {
    const { gaps } = await draftMemo({ cwd, target: "./other.html" });
    assert.deepEqual(gaps, ["No goal in LAZULI.md has this Target: ./other.html"]);
  });
});

const report = async (cwd, target, findings) => {
  await fs.mkdir(path.join(cwd, ".lazuli"), { recursive: true });
  await fs.writeFile(path.join(cwd, ".lazuli", "report.json"), JSON.stringify({ target, findings }));
};

test("a decision marked followed for a rule the latest report fails is a gap, not a decision", async () => {
  await withProject(lazuli({ decisions: [{ decision: "One blue button", piece: "Home", rule: "PA4 followed" }] }), async (cwd) => {
    await report(cwd, path.join(cwd, "index.html"), [{ ruleId: "PA4", level: "fail", width: 1440, message: "two pure colors" }]);
    const { text, gaps } = await draftMemo({ cwd });
    assert.ok(gaps.includes('Decision "One blue button": PA4 is marked followed but check-design reports a fail for PA4.'), gaps.join("|"));
    assert.ok(!text.includes("### One blue button"));
  });
});

test("a report of another page, or with no fail for the rule, adds no gap", async () => {
  await withProject(lazuli({ decisions: [{ decision: "One blue button", piece: "Home", rule: "PA4 followed" }] }), async (cwd) => {
    await report(cwd, "./other.html", [{ ruleId: "PA4", level: "fail", width: 1440, message: "x" }]);
    assert.ok((await draftMemo({ cwd })).text.includes("### One blue button"));
    await report(cwd, "./index.html", [{ ruleId: "PA4", level: "hint", width: 1440, message: "x" }]);
    assert.ok((await draftMemo({ cwd })).text.includes("### One blue button"));
  });
});

test("a break on a piece that is not a goal is a gap", async () => {
  await withProject(lazuli({ breaks: [{ rule: "PA4", piece: "Old name", effect: "lost", status: "kept" }] }), async (cwd) => {
    const { text, gaps } = await draftMemo({ cwd });
    assert.ok(gaps.includes('Break "PA4" on Old name: "Old name" is not a goal.'), gaps.join("|"));
    assert.ok(!text.includes("lost"));
  });
});

test("a task record leaves the gate and the memo unchanged", async () => {
  await withProject(lazuli({ decisions: [{ decision: "One blue button", piece: "Home", rule: "PA4 followed" }] }), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const before = await draftMemo({ cwd });
    const gateBefore = await checkGoals({ cwd });
    const t = await fakeTask(cwd, { maps: [stepMap(1, { url: "file:///c:/x/index.html", local: true, actions: [action("e1")] })] });
    await appendRecord({ cwd, kind: "task", data: { taskId: t.taskId, piece: "Home", task: "ask for a quote", tester: "fresh agent", outcome: "stuck", reason: null, remembered: "nothing clear", steps: [], counts: { steps: 1, hesitations: 1, scrolls: 0 } } });
    assert.equal((await readRecords(cwd, "./index.html")).length, 3);
    assert.deepEqual(await draftMemo({ cwd }), before);
    assert.deepEqual(await checkGoals({ cwd }), gateBefore);
  });
});

test("draft-memo shows an accepted hint and flags an accepted fail", async () => {
  await withProject(lazuli({ decisions: [{ decision: "Long lines stay", piece: "Home", rule: "TR1 accepted" }, { decision: "Ship in two steps", piece: "Home", rule: "none" }] }), async (cwd) => {
    await report(cwd, "./index.html", [{ ruleId: "TR1", level: "hint", width: 1440, message: "x" }]);
    const { text, gaps } = await draftMemo({ cwd });
    assert.match(text, /\n### Long lines stay\nLogged by the builder \(not checked by the reviewer\):\nGoal: ask for a quote\nHint left open on purpose: TR1 \(.+\)\nMeasure: contrast 7:1\n/);
    assert.match(text, /\n### Ship in two steps\nLogged by the builder \(not checked by the reviewer\):\nGoal: ask for a quote\nMeasure: contrast 7:1\n/);
    assert.ok(!gaps.some((g) => g.includes("Ship in two steps") || g.includes("Long lines stay")), gaps.join("|"));
    await report(cwd, "./index.html", [{ ruleId: "TR1", level: "fail", width: 1440, message: "x" }]);
    const failed = await draftMemo({ cwd });
    assert.ok(failed.gaps.includes('Decision "Long lines stay": TR1 is marked accepted but check-design reports a fail for TR1.'), failed.gaps.join("|"));
    assert.ok(!failed.text.includes("### Long lines stay"));
  });
});

test("superseded breaks are no gap, on a missing piece or with an unknown rule", async () => {
  const md = lazuli({
    breaks: [
      { rule: "PA4", piece: "Old name", effect: "lost", status: "superseded" },
      { rule: "ZZ99", piece: "Home", effect: "gone", status: "superseded" },
    ],
    decisions: [{ decision: "One blue button", piece: "Home", rule: "PA4 followed" }],
  });
  await withProject(md, async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const { gaps, text } = await draftMemo({ cwd });
    assert.deepEqual(gaps, []);
    assert.ok(!text.includes("lost") && !text.includes("gone"));
    await fs.writeFile(path.join(cwd, "LAZULI.md"), md);
    const r = spawnSync(process.execPath, [fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url)), "draft-memo"], { encoding: "utf8", cwd });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});

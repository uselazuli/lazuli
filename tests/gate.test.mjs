import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gateStatus } from "../src/project/gate.mjs";
import { isStale, linkedFiles, readEdits, recordEdit } from "../src/project/edits.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";
import { targetKey } from "../src/project/match.mjs";
import { appendRecord } from "../src/project/records.mjs";
import { checkGoals, formatGate } from "../src/commands/check-goals.mjs";
import { draftMemo } from "../src/commands/draft-memo.mjs";
import { action, fakeTask, stepMap } from "./helpers/task.mjs";
import { capture } from "../src/commands/capture.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const GOAL = (piece, target = "./index.html") => [`- Piece: ${piece}`, ...(target ? [`  - Target: ${target}`] : []), "  - Understand: a", "  - Feel: b", "  - Do: c"];

function lazuli({ mode = "delegate", goals = [GOAL("Home")], breaks = [] } = {}) {
  return [
    "# LAZULI.md",
    "",
    ...(mode ? ["## Mode", "", mode, ""] : []),
    "## Goals",
    "",
    ...goals.flat(),
    "",
    ...(breaks.length > 0 ? ["## Breaks", "", ...breaks.flat(), ""] : []),
  ].join("\n");
}

const MIN = 60000;

// A project with index.html (old mtime), a LAZULI.md and nothing else. No browser.
async function project(md = lazuli()) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-gate-"));
  await fs.writeFile(path.join(cwd, "LAZULI.md"), md);
  await fs.writeFile(path.join(cwd, "index.html"), "<p>x</p>");
  const old = new Date(Date.now() - 10 * MIN);
  await fs.utimes(path.join(cwd, "index.html"), old, old);
  return cwd;
}

// A capture folder as capture would leave it, taken `agoMin` minutes ago.
async function fakeCapture(cwd, { captureId = "20261126T100000000Z", target = "./index.html", agoMin = 5 } = {}) {
  const key = targetKey(target, cwd);
  const dir = path.join(cwd, ".lazuli", "captures", key, captureId);
  await fs.mkdir(dir, { recursive: true });
  const manifest = { target, key, captureId, capturedAt: new Date(Date.now() - agoMin * MIN).toISOString(), widths: [1440], dir: path.relative(cwd, dir), targetFile: "index.html", blind: { token: "aaaaaaaaaaaa", dir: path.join(os.tmpdir(), "lz-gate-none"), prompt: "x", images: {} } };
  await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify(manifest));
  return manifest;
}

const lvl = (piece, over = {}) => ({ piece, understand: "met", feel: "met", do: "met", evidence: "seen", ...over });

// Records a first look and a review for the capture.
async function review(cwd, captureId, { verdict = "approve", goals = [lvl("Home")], fixes } = {}) {
  await appendRecord({ cwd, kind: "first-look", data: { captureId, reader: "fresh agent", answers: [{ width: 1440, about: "a", mainAction: "b", feeling: "c" }] } });
  return appendRecord({ cwd, kind: "review", data: { captureId, reviewer: "fresh agent", verdict, idea: "none", goals, fixes: fixes ?? (verdict === "approve" ? [] : ["change it"]) } });
}

async function gate(cwd, target) {
  return gateStatus({ cwd, md: await readLazuliMd(cwd), ...(target ? { target } : {}) });
}

async function withProject(md, fn) {
  const cwd = await project(md);
  try {
    await fn(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("no records gives not-checked and an item", async () => {
  await withProject(lazuli(), async (cwd) => {
    const g = await gate(cwd);
    assert.equal(g.passed, false);
    assert.equal(g.mode, "delegate");
    assert.deepEqual(g.goals, [{ piece: "Home", target: "./index.html", status: "not-checked", verdict: null, reviewedAt: null, reviewer: null }]);
    assert.deepEqual(g.items, ["Home: no recorded check. Run capture, the first look and review-design."]);
  });
});

test("a met approve review passes", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    const r = await review(cwd, c.captureId);
    const g = await gate(cwd);
    assert.equal(g.passed, true);
    assert.equal(g.goals[0].status, "met");
    assert.equal(g.goals[0].verdict, "approve");
    assert.equal(g.goals[0].reviewedAt, r.at);
    assert.equal(g.goals[0].reviewer, "fresh agent");
    assert.deepEqual(g.items, []);
  });
});

test("a partly goal does not pass", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId, { goals: [lvl("Home", { feel: "partly" })] });
    const g = await gate(cwd);
    assert.equal(g.passed, false);
    assert.equal(g.goals[0].status, "partly");
    assert.equal(g.items.length, 1);
    assert.match(g.items[0], /^Home: the reviewer judged this goal partly met/);
  });
});

test("a missed goal is reported as missed", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId, { verdict: "redo", goals: [lvl("Home", { do: "missed", feel: "partly" })] });
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "missed");
    assert.equal(g.goals[0].verdict, "redo");
    assert.equal(g.passed, false);
  });
});

test("a fix verdict does not pass even when goals are met", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId, { verdict: "fix" });
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "met");
    assert.equal(g.goals[0].verdict, "fix");
    assert.equal(g.passed, false);
    assert.match(g.items[0], /^Home: .*fix/);
  });
});

test("a review older than a file edit is stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const later = new Date(Date.now() - 1 * MIN);
    await fs.utimes(path.join(cwd, "index.html"), later, later);
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "stale");
    assert.equal(g.passed, false);
    assert.deepEqual(g.items, ["Home: the review is older than the last edit. Capture and review again."]);
  });
});

test("a recorded hook edit after the capture is stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    assert.equal((await gate(cwd)).passed, true);
    await recordEdit({ cwd, sessionId: "s1", file: "styles.css" });
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "stale");
    assert.equal(g.passed, false);
  });
});

test("an edit recorded before the capture does not make it stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    await recordEdit({ cwd, sessionId: "s1", file: "styles.css" });
    await new Promise((r) => setTimeout(r, 20));
    const c = await fakeCapture(cwd, { agoMin: 0 });
    await review(cwd, c.captureId);
    assert.equal((await gate(cwd)).passed, true);
  });
});

test("a trying break blocks, kept does not", async () => {
  const brk = (status) => ["- Rule: PA4", "  - Piece: Home", "  - Effect: loud", "  - Check: ask", `  - Status: ${status}`];
  await withProject(lazuli({ breaks: [brk("trying")] }), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const g = await gate(cwd);
    assert.equal(g.passed, false);
    assert.deepEqual(g.tryingBreaks, [{ rule: "PA4", piece: "Home" }]);
    assert.deepEqual(g.items, ["Break PA4 on Home is still trying. Keep it or revert it."]);
  });
  await withProject(lazuli({ breaks: [brk("kept")] }), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const g = await gate(cwd);
    assert.equal(g.passed, true);
    assert.deepEqual(g.tryingBreaks, []);
  });
});

test("a goal without target is a note, not a block", async () => {
  await withProject(lazuli({ goals: [GOAL("Home"), GOAL("Footer", null)] }), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const g = await gate(cwd);
    assert.equal(g.passed, true);
    const footer = g.goals.find((x) => x.piece === "Footer");
    assert.equal(footer.status, "no-target");
    assert.equal(footer.target, null);
    assert.deepEqual(g.notes.filter((n) => /has no Target/.test(n)), ['"Footer" has no Target, so Lazuli cannot check it; check it by hand.']);
    assert.deepEqual(g.items, []);
  });
});

test("the gate finds records written under another form of the target", async () => {
  await withProject(lazuli(), async (cwd) => {
    const abs = path.join(cwd, "index.html");
    const c = await fakeCapture(cwd, { target: abs });
    await review(cwd, c.captureId);
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "met");
    assert.equal(g.passed, true);
  });
});

test("no mode reads as director", async () => {
  await withProject(lazuli({ mode: null }), async (cwd) => {
    const g = await gate(cwd);
    assert.equal(g.mode, "director");
  });
});

test("a target limits the goals to that page", async () => {
  await withProject(lazuli({ goals: [GOAL("Home"), GOAL("Docs", "./docs.html"), GOAL("Footer", null)] }), async (cwd) => {
    const g = await gate(cwd, "./docs.html");
    assert.deepEqual(g.goals.map((x) => x.piece), ["Docs"]);
    assert.deepEqual(g.notes, []);
  });
});

test("a review that does not judge the goal leaves it not-checked", async () => {
  await withProject(lazuli({ goals: [GOAL("Home")] }), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    // The goal is renamed after the review was recorded.
    await fs.writeFile(path.join(cwd, "LAZULI.md"), lazuli({ goals: [GOAL("Landing")] }));
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "not-checked");
    assert.equal(g.passed, false);
  });
});

test("a URL goal with a check says freshness comes from recorded edits, once", async () => {
  const url = "http://localhost:3000/";
  await withProject(lazuli({ goals: [GOAL("Home", url), GOAL("Pricing", url)] }), async (cwd) => {
    const key = targetKey(url, cwd);
    const dir = path.join(cwd, ".lazuli", "captures", key, "20261126T100000000Z");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify({ target: url, key, captureId: "20261126T100000000Z", capturedAt: new Date(Date.now() - 5 * MIN).toISOString(), widths: [1440], dir: path.relative(cwd, dir), targetFile: null, blind: { token: "aaaaaaaaaaaa", dir: path.join(os.tmpdir(), "lz-gate-none"), prompt: "x", images: {} } }));
    await review(cwd, "20261126T100000000Z", { goals: [lvl("Home"), lvl("Pricing")] });
    const g = await gate(cwd);
    assert.equal(g.passed, true);
    assert.equal(g.notes.filter((n) => /recorded/.test(n)).length, 1);
    assert.match(g.notes[0], /^A URL target is checked for freshness only from edits the hook recorded/);
  });
});

test("edits.json: missing or invalid reads as empty, edits accumulate per session", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-edits-"));
  try {
    assert.deepEqual(await readEdits(cwd), { lastEditAt: null, sessions: {} });
    await fs.mkdir(path.join(cwd, ".lazuli"));
    await fs.writeFile(path.join(cwd, ".lazuli", "edits.json"), "{ nope");
    assert.equal((await readEdits(cwd)).corrupt, true);
    await fs.rm(path.join(cwd, ".lazuli", "edits.json"));
    await recordEdit({ cwd, sessionId: "s1", file: "a.css" });
    await recordEdit({ cwd, sessionId: "s1", file: "a.css" });
    await recordEdit({ cwd, sessionId: "s2", file: "b.html" });
    const e = await readEdits(cwd);
    assert.deepEqual(e.sessions.s1.files, ["a.css"]);
    assert.deepEqual(e.sessions.s2.files, ["b.html"]);
    assert.ok(Date.parse(e.lastEditAt) >= Date.parse(e.sessions.s1.lastEditAt));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("isStale compares the capture time with the file and the recorded edits", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-stale-"));
  try {
    const file = path.join(cwd, "p.html");
    await fs.writeFile(file, "x");
    const t = Date.now();
    await fs.utimes(file, new Date(t - 10 * MIN), new Date(t - 10 * MIN));
    const at = new Date(t - 5 * MIN).toISOString();
    const none = { lastEditAt: null, sessions: {} };
    assert.equal(isStale({ capturedAt: at, targetFile: file }, none), false);
    assert.equal(isStale({ capturedAt: at, targetFile: null }, none), false);
    assert.equal(isStale({ capturedAt: at, targetFile: null }, { lastEditAt: new Date(t).toISOString(), sessions: {} }), true);
    await fs.utimes(file, new Date(t), new Date(t));
    assert.equal(isStale({ capturedAt: at, targetFile: file }, none), true);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a review record with a missing or unknown level is never read as met", async () => {
  for (const bad of [{ feel: "ok" }, { feel: undefined }, { do: 3 }]) {
    await withProject(lazuli(), async (cwd) => {
      const c = await fakeCapture(cwd);
      await review(cwd, c.captureId);
      // Corrupt the stored record by hand, as a damaged or partial file would be.
      const file = path.join(cwd, ".lazuli", "records", `${c.key}.json`);
      const stored = JSON.parse(await fs.readFile(file, "utf8"));
      Object.assign(stored.records.at(-1).data.goals[0], bad);
      await fs.writeFile(file, JSON.stringify(stored));
      const g = await gate(cwd);
      assert.equal(g.goals[0].status, "not-checked", JSON.stringify(bad));
      assert.equal(g.passed, false);
      assert.match(g.items[0], /^Home: the recorded review has a missing or unknown level/);
    });
  }
});

test("a target that matches no goal does not pass", async () => {
  await withProject(lazuli(), async (cwd) => {
    const g = await gate(cwd, "./nowhere.html");
    assert.equal(g.passed, false);
    assert.deepEqual(g.goals, []);
    assert.deepEqual(g.items, ["No goal in LAZULI.md has this Target: ./nowhere.html"]);
  });
});

test("a project with no goal that has a Target cannot pass", async () => {
  await withProject(lazuli({ goals: [GOAL("Footer", null)] }), async (cwd) => {
    const g = await gate(cwd);
    assert.equal(g.passed, false);
    assert.ok(g.notes.includes("No goal has a Target, so nothing can be gated."), g.notes.join("|"));
  });
});

test("a linked stylesheet written after the capture makes the review stale; remote and missing ones do not", async () => {
  const html = '<link rel="stylesheet" href="site.css?v=1"><link href="https://cdn.example/x.css" rel="stylesheet"><script src="missing.js"></script><img src=\'img/a b.png\'>';
  await withProject(lazuli(), async (cwd) => {
    await fs.writeFile(path.join(cwd, "index.html"), html);
    await fs.mkdir(path.join(cwd, "img"));
    await fs.writeFile(path.join(cwd, "site.css"), "a{}");
    await fs.writeFile(path.join(cwd, "img", "a b.png"), "x");
    const old = new Date(Date.now() - 10 * MIN);
    for (const f of ["index.html", "site.css", path.join("img", "a b.png")]) {
      await fs.utimes(path.join(cwd, f), old, old);
    }
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const fresh = await gate(cwd);
    assert.equal(fresh.passed, true);
    assert.ok(fresh.notes.some((n) => /stylesheets, scripts and images it references directly/.test(n)));
    const later = new Date(Date.now() - 1 * MIN);
    await fs.utimes(path.join(cwd, "img", "a b.png"), later, later);
    assert.equal((await gate(cwd)).goals[0].status, "stale");
    await fs.utimes(path.join(cwd, "img", "a b.png"), old, old);
    await fs.utimes(path.join(cwd, "site.css"), later, later);
    assert.equal((await gate(cwd)).goals[0].status, "stale");
  });
});

test("isStale uses the latest of the top-level time and every session", () => {
  const manifest = { capturedAt: new Date(Date.now() - 5 * MIN).toISOString(), targetFile: null };
  const old = new Date(Date.now() - 10 * MIN).toISOString();
  const recent = new Date().toISOString();
  assert.equal(isStale(manifest, { lastEditAt: old, sessions: { a: { files: [], lastEditAt: recent } } }), true);
  assert.equal(isStale(manifest, { lastEditAt: old, sessions: { a: { files: [], lastEditAt: old } } }), false);
});

test("a corrupt edits.json counts as stale and adds a note", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    await fs.writeFile(path.join(cwd, ".lazuli", "edits.json"), "{ nope");
    assert.equal((await readEdits(cwd)).corrupt, true);
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "stale");
    assert.equal(g.passed, false);
    assert.ok(g.notes.some((n) => /edits\.json could not be read/.test(n)));
  });
});

test("linkedFiles skips every remote, absolute, encoded-absolute and out-of-project reference", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-linked-"));
  try {
    const site = path.join(cwd, "site");
    await fs.mkdir(path.join(site, "css"), { recursive: true });
    const refs = [
      "%2F%2Fevil%2Fshare%2Fx.png",
      "C%3A/win.png",
      "C:\\win.png",
      "\\\\evil\\share\\x.png",
      "//evil/share/x.png",
      "/etc/passwd",
      "http://example.com/a.css",
      "../../secret.css",
      "..%2F..%2Fsecret.css",
      "css/../../secret.css",
      "..\\..\\secret.css",
    ];
    const html = refs.map((r) => '<img src="' + r + '">').join("") + '<img alt="x src=sneaky.png" src="css/ok.css"><link href=plain.css rel=stylesheet>';
    const page = path.join(site, "index.html");
    await fs.writeFile(page, html);
    const got = linkedFiles(page, site).map((f) => path.relative(site, f).split(path.sep).join("/")).sort();
    assert.deepEqual(got, ["css/ok.css", "plain.css"]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("isStale does not stat a file outside the project even when it is newer", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-outside-"));
  try {
    const site = path.join(cwd, "site");
    await fs.mkdir(site);
    await fs.writeFile(path.join(cwd, "secret.css"), "a{}");
    const page = path.join(site, "index.html");
    await fs.writeFile(page, '<link rel="stylesheet" href="../secret.css">');
    const old = new Date(Date.now() - 10 * MIN);
    await fs.utimes(page, old, old);
    const manifest = { capturedAt: new Date(Date.now() - 5 * MIN).toISOString(), targetFile: page };
    assert.equal(isStale(manifest, { lastEditAt: null, sessions: {} }, site), false);
    assert.equal(isStale(manifest, { lastEditAt: null, sessions: {} }, cwd), true);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("recordEdit keeps valid sessions and never writes corrupt; an unreadable file is not replaced", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-edits2-"));
  try {
    await recordEdit({ cwd, sessionId: "s1", file: "a.css" });
    const file = path.join(cwd, ".lazuli", "edits.json");
    await fs.writeFile(file, "{ nope");
    await recordEdit({ cwd, sessionId: "s2", file: "b.css" });
    const stored = JSON.parse(await fs.readFile(file, "utf8"));
    assert.ok(!("corrupt" in stored));
    assert.deepEqual(Object.keys(stored.sessions), ["s2"]);
    await fs.rm(file);
    await fs.mkdir(file);
    await assert.rejects(recordEdit({ cwd, sessionId: "s3", file: "c.css" }), /Cannot read .*edits\.json/);
    assert.ok((await fs.stat(file)).isDirectory());
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the corrupt edits.json note is skipped when no review exists", async () => {
  await withProject(lazuli(), async (cwd) => {
    await fs.mkdir(path.join(cwd, ".lazuli"), { recursive: true });
    await fs.writeFile(path.join(cwd, ".lazuli", "edits.json"), "{ nope");
    const g = await gate(cwd);
    assert.ok(!g.notes.some((n) => /edits\.json/.test(n)));
  });
});

test("a goal whose text changed after the review is stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    assert.equal((await gate(cwd)).passed, true);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), lazuli().replace("Understand: a", "Understand: changed"));
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "stale");
    assert.equal(g.passed, false);
    assert.deepEqual(g.items, ["Goal Home changed after it was reviewed."]);
  });
});

test("an idea that changed after the review makes the goals stale", async () => {
  const withIdea = (text) => lazuli().replace("## Goals", `## Idea\n\n${text}\n\n## Goals`);
  await withProject(withIdea("A logbook of small squares."), async (cwd) => {
    const c = await fakeCapture(cwd);
    await appendRecord({ cwd, kind: "first-look", data: { captureId: c.captureId, reader: "r", answers: [{ width: 1440, about: "a", mainAction: "b", feeling: "c" }] } });
    await appendRecord({ cwd, kind: "review", data: { captureId: c.captureId, reviewer: "r", verdict: "approve", idea: "shown", goals: [lvl("Home")], fixes: [] } });
    assert.equal((await gate(cwd)).passed, true);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), withIdea("A different idea."));
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "stale");
    assert.equal(g.passed, false);
    assert.deepEqual(g.items, ["The idea changed after the review."]);
  });
});

test("a review record that kept no goal text is stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const file = path.join(cwd, ".lazuli", "records", `${c.key}.json`);
    const stored = JSON.parse(await fs.readFile(file, "utf8"));
    delete stored.records.at(-1).data.goals[0].goalText;
    await fs.writeFile(file, JSON.stringify(stored));
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "stale");
    assert.equal(g.passed, false);
  });
});

test("adding a Rhythm line does not make a recorded review stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    assert.equal((await gate(cwd)).passed, true);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), lazuli().replace("  - Do: c", "  - Do: c\n  - Rhythm: breathe, steady, climax"));
    const md = await readLazuliMd(cwd);
    assert.deepEqual(md.goals[0].rhythm, ["breathe", "steady", "climax"]);
    assert.deepEqual(md.problems, []);
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "met");
    assert.equal(g.passed, true);
    assert.deepEqual(g.items, []);
  });
});

test("adding an Audience paragraph does not make a recorded review stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    assert.equal((await gate(cwd)).passed, true);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), `${lazuli()}\n## Audience\n\nParents of toddlers, 28 to 40, Brazil.\n`);
    const md = await readLazuliMd(cwd);
    assert.equal(md.audience, "Parents of toddlers, 28 to 40, Brazil.");
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "met");
    assert.equal(g.passed, true);
    assert.deepEqual(g.items, []);
  });
});

test("adding a Size line does not make a recorded review stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    assert.equal((await gate(cwd)).passed, true);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), lazuli().replace("  - Do: c", "  - Do: c\n  - Size: 1200x630"));
    const md = await readLazuliMd(cwd);
    assert.deepEqual(md.goals[0].size, [{ width: 1200, height: 630 }]);
    assert.deepEqual(md.problems, []);
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "met");
    assert.equal(g.passed, true);
    assert.deepEqual(g.items, []);
  });
});

test("adding Brand tokens does not make a recorded review stale", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    assert.equal((await gate(cwd)).passed, true);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), `${lazuli()}\n## Brand\n\n- Color: ink #1a1a1a\n- Font: Inter\n- Symbol: brand/symbol.svg\n`);
    const md = await readLazuliMd(cwd);
    assert.deepEqual(md.brand, { colors: [{ name: "ink", hex: "#1a1a1a" }], fonts: [{ name: "Inter", role: null }], symbols: [{ file: "brand/symbol.svg", upTo: null }] });
    assert.deepEqual(md.problems, []);
    const g = await gate(cwd);
    assert.equal(g.goals[0].status, "met");
    assert.equal(g.passed, true);
    assert.deepEqual(g.items, []);
  });
});

// A closed simulated task on the same page, recorded as record-task would leave it.
async function taskRecord(cwd, outcome = "done") {
  const t = await fakeTask(cwd, { maps: [stepMap(1, { url: "file:///c:/x/index.html", local: true, actions: [action("e1")] })] });
  await appendRecord({ cwd, kind: "task", data: { taskId: t.taskId, piece: "Home", task: "c", tester: "fresh agent", outcome, reason: null, remembered: "x", steps: [], counts: { steps: 1, hesitations: 0, scrolls: 0 } } });
}

test("a task record leaves the gate and the memo unchanged", async () => {
  await withProject(lazuli(), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const before = await gate(cwd);
    const memo = await draftMemo({ cwd });
    await taskRecord(cwd);
    assert.deepEqual(await gate(cwd), before);
    assert.deepEqual(await draftMemo({ cwd }), memo);
  });
});

// Piece and symbol goals count in the gate. An HTML piece and an SVG symbol each go through
// a real capture, a recorded review and a passing check-goals, like a page.
test("an HTML piece goal passes check-goals after capture and review", { skip: noBrowser }, async () => {
  const goals = [[...GOAL("Open Graph", "./og.html"), "  - Size: 1200x630"]];
  await withProject(lazuli({ goals }), async (cwd) => {
    await fs.writeFile(path.join(cwd, "og.html"), "<!doctype html><title>og</title><p>Open Graph piece</p>");
    const old = new Date(Date.now() - 10 * MIN);
    await fs.utimes(path.join(cwd, "og.html"), old, old);
    assert.equal((await checkGoals({ cwd })).passed, false);
    const c = await capture({ target: "./og.html", widths: [1440], cwd, browser: await sharedBrowser() });
    await review(cwd, c.captureId, { goals: [lvl("Open Graph")] });
    const g = await checkGoals({ cwd });
    assert.deepEqual(g.goals.map((x) => [x.piece, x.status]), [["Open Graph", "met"]]);
    assert.equal(g.passed, true, JSON.stringify(g.items));
  });
});

// An .svg target is drawn through an <img> on a fixed canvas, a white half and a black half, and shot viewport
// only. The <script> is there to show the capture never opens the SVG as a document (an image cannot run it).
test("an SVG symbol goal passes check-goals after capture and review", { skip: noBrowser }, async () => {
  const goals = [GOAL("Symbol", "./brand/symbol.svg")];
  await withProject(lazuli({ goals }), async (cwd) => {
    await fs.mkdir(path.join(cwd, "brand"));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><script>document.documentElement.setAttribute("data-ran", "1")</script><rect x="8" y="8" width="48" height="48" fill="#23399a"/></svg>`;
    await fs.writeFile(path.join(cwd, "brand", "symbol.svg"), svg);
    const old = new Date(Date.now() - 10 * MIN);
    await fs.utimes(path.join(cwd, "brand", "symbol.svg"), old, old);
    assert.equal((await checkGoals({ cwd })).passed, false);
    const c = await capture({ target: "./brand/symbol.svg", widths: [1440], cwd, browser: await sharedBrowser() });
    assert.deepEqual(c.widths, [1440]);
    for (const w of ["1440"]) {
      await fs.access(path.join(c.dir, c.first[w]));
      await fs.access(path.join(c.dir, c.full[w]));
    }
    assert.ok(
      c.notes.includes("The target is an SVG: it was drawn through an image on white and on black on a 1440x900 canvas, viewport only, and no script in it ran."),
      JSON.stringify(c.notes),
    );
    await review(cwd, c.captureId, { goals: [lvl("Symbol")] });
    const g = await checkGoals({ cwd });
    assert.deepEqual(g.goals.map((x) => [x.piece, x.status]), [["Symbol", "met"]]);
    assert.equal(g.passed, true, JSON.stringify(g.items));
  });
});

// Pixels of a PNG file whose channels are all at least min (light) or all at most max (dark), counted in the
// left and the right half, read back in the browser.
async function countPixels(file, { min = null, max = null }) {
  const context = await (await sharedBrowser()).newContext();
  try {
    const page = await context.newPage();
    const src = `data:image/png;base64,${(await fs.readFile(file)).toString("base64")}`;
    return await page.evaluate(
      async ({ src, min, max }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const out = { left: 0, right: 0 };
        for (let i = 0; i < d.length; i += 4) {
          const ch = [d[i], d[i + 1], d[i + 2]];
          const hit = min !== null ? ch.every((v) => v >= min) : ch.every((v) => v <= max);
          if (hit) out[(i / 4) % c.width < c.width / 2 ? "left" : "right"] += 1;
        }
        return out;
      },
      { src, min, max },
    );
  } finally {
    await context.close();
  }
}

// A light symbol made for dark grounds shows on the black half of the capture and in the blind first look.
test("a light SVG symbol shows on the black half of its capture and of the blind image", { skip: noBrowser }, async () => {
  const goals = [GOAL("Light symbol", "./brand/symbol-light.svg")];
  await withProject(lazuli({ goals }), async (cwd) => {
    await fs.mkdir(path.join(cwd, "brand"));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="8" y="8" width="48" height="48" fill="#f6f1e7"/></svg>`;
    await fs.writeFile(path.join(cwd, "brand", "symbol-light.svg"), svg);
    const c = await capture({ target: "./brand/symbol-light.svg", widths: [390], cwd, browser: await sharedBrowser() });
    // The light fill (#f6f1e7: every channel 231 or more) on the black half; the white half is light everywhere.
    for (const file of [path.join(c.dir, c.first["390"]), c.blind.images["390"]]) {
      const light = await countPixels(file, { min: 225 });
      const dark = await countPixels(file, { max: 10 });
      assert.ok(light.right > 1000, `${file}: ${JSON.stringify(light)}`);
      assert.ok(dark.right > 1000 && dark.left === 0, `${file}: ${JSON.stringify(dark)}`);
    }
  });
});

test("check-goals: a done task alone leaves passed false", async () => {
  await withProject(lazuli(), async (cwd) => {
    await taskRecord(cwd, "done");
    const g = await checkGoals({ cwd });
    assert.equal(g.passed, false);
    assert.equal(g.goals[0].status, "not-checked");
    assert.deepEqual(g.items, ["Home: no recorded check. Run capture, the first look and review-design."]);
  });
});

test("the gate shows pending with its reason and does not pass", async () => {
  await withProject(lazuli(), async (cwd) => {
    const m = await fakeCapture(cwd);
    await appendRecord({ cwd, kind: "review", data: { captureId: m.captureId, verdict: "pending", reason: "no fresh agent in this host" } });
    const g = await checkGoals({ cwd });
    assert.equal(g.passed, false);
    assert.equal(g.goals[0].status, "pending");
    assert.deepEqual(g.items, ["Home: review pending (no fresh agent in this host). Run the first look and the review, then record them, before delivery."]);
    assert.ok(formatGate(g).includes("Home [pending], pending: no fresh agent in this host"));
    const memo = await draftMemo({ cwd });
    assert.ok(memo.gaps.includes("Home: The review is pending (no fresh agent in this host); no first look or review was run."), memo.gaps.join("\n"));
  });
});

test("a real review recorded after a pending one passes the gate", async () => {
  await withProject(lazuli(), async (cwd) => {
    const m = await fakeCapture(cwd);
    await appendRecord({ cwd, kind: "review", data: { captureId: m.captureId, verdict: "pending", reason: "no reviewer" } });
    await review(cwd, m.captureId);
    assert.equal((await gate(cwd)).passed, true);
  });
});

test("the gate gives an options goal status options and passes on the page goal alone", async () => {
  const brk = ["- Rule: PA11", "  - Piece: Options", "  - Effect: loud", "  - Check: ask", "  - Status: trying"];
  await withProject(lazuli({ goals: [GOAL("Options", "./options/*.html"), GOAL("Home")], breaks: [brk] }), async (cwd) => {
    const c = await fakeCapture(cwd);
    await review(cwd, c.captureId);
    const g = await gate(cwd);
    assert.deepEqual(g.goals[0], { piece: "Options", target: "./options/*.html", status: "options", verdict: null, reviewedAt: null, reviewer: null });
    assert.equal(g.goals[1].status, "met");
    assert.ok(g.notes.includes('"Options" covers option files (./options/*.html); options are not gated. Give the chosen page its own goal.'));
    assert.deepEqual(g.tryingBreaks, []);
    assert.deepEqual(g.items, []);
    assert.equal(g.passed, true);
  });
  // Alone, an options goal gates nothing, so the gate cannot pass.
  await withProject(lazuli({ goals: [GOAL("Options", "./options/*.html")] }), async (cwd) => {
    const g = await gate(cwd);
    assert.equal(g.passed, false);
    assert.equal(g.goals[0].status, "options");
  });
});

// Lazuli 1.0 keyed a page by its path as written; a project opened through a link (a junction here) kept its
// capture and records under that key. They still count: nothing recorded before is orphaned.
test("a review recorded under the key of the path as written (Lazuli 1.0, through a link) still passes the gate", async () => {
  const real = await project();
  const link = `${real}-link`;
  await fs.symlink(real, link, process.platform === "win32" ? "junction" : "dir");
  try {
    const old = targetKey("./index.html", link, false);
    assert.notEqual(old, targetKey("./index.html", link));
    const captureId = "20261126T100000000Z";
    const dir = path.join(link, ".lazuli", "captures", old, captureId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify({ target: "./index.html", key: old, captureId, capturedAt: new Date(Date.now() - 5 * MIN).toISOString(), widths: [1440], dir: path.relative(link, dir), targetFile: "index.html", blind: null }));
    await review(link, captureId);
    assert.ok(await fs.stat(path.join(link, ".lazuli", "records", `${old}.json`)));
    const g = await gate(link);
    assert.equal(g.goals[0].status, "met", JSON.stringify(g.goals));
    assert.equal(g.passed, true);
  } finally {
    // The link alone, never recursively: a recursive remove would follow it into the project.
    await fs.rm(link);
    await fs.rm(real, { recursive: true, force: true });
  }
});

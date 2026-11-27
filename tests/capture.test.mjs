import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capture as realCapture } from "../src/commands/capture.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { NOT_MOTION } from "./helpers/areas.mjs";
import { appendRecord } from "../src/project/records.mjs";
import { action, fakeTask, stepMap } from "./helpers/task.mjs";

const FIXTURE = fileURLToPath(new URL("./fixtures/sites/goals", import.meta.url));
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const opts = { skip: noBrowser };

// Every capture makes an lz-* blind folder in the temp folder; the tests remove the ones they make.
const blindDirs = [];
after(async () => {
  for (const d of blindDirs) {
    await fs.rm(d, { recursive: true, force: true });
  }
});
async function capture(args) {
  const m = await realCapture(args);
  blindDirs.push(m.blind.dir);
  return m;
}

async function tempSite() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-capture-"));
  await fs.cp(FIXTURE, cwd, { recursive: true });
  return cwd;
}

async function withSite(fn) {
  const cwd = await tempSite();
  try {
    return await fn(cwd, await sharedBrowser());
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("capture writes first and full images per width", opts, async () => {
  await withSite(async (cwd, browser) => {
    const m = await capture({ target: "./index.html", widths: [1440, 390], cwd, browser });
    assert.deepEqual(m.widths, [1440, 390]);
    assert.match(m.captureId, /^\d{8}T\d{9}Z$/);
    assert.ok(m.dir.startsWith(path.join(cwd, ".lazuli", "captures")));
    for (const w of [1440, 390]) {
      for (const kind of ["first", "full"]) {
        const rel = m[kind][String(w)];
        assert.equal(rel, `${kind}-${w}.png`);
        const bytes = await fs.readFile(path.join(m.dir, rel));
        assert.deepEqual(bytes.subarray(0, 8), PNG);
      }
    }
    const saved = JSON.parse(await fs.readFile(path.join(m.dir, "capture.json"), "utf8"));
    assert.equal(saved.captureId, m.captureId);
  });
});

test("first-look.md is blind", opts, async () => {
  await withSite(async (cwd, browser) => {
    const m = await capture({ target: "./index.html", widths: [1440, 390], cwd, browser });
    const text = await fs.readFile(m.blind.prompt, "utf8");
    assert.ok(text.includes(path.join(m.blind.dir, "1.png")));
    assert.ok(text.includes(path.join(m.blind.dir, "2.png")));
    assert.ok(!text.includes(m.dir) && !text.includes(cwd));
    assert.ok(!text.includes("full-"));
    for (const q of ["1. What is this about?", "2. What is the main action, the one thing this screen wants you to do?", "3. What does it feel like?"]) {
      assert.ok(text.includes(q), q);
    }
    assert.ok(text.includes(`{"captureId": "${m.captureId}", "reader": "<who read it>"`));
    for (const secret of ["zebra-calm", "walrus-signup", "orchid-trust", "because-builder-reason", "LAZULI", "logbook", "trying", "Rhythm", "climax", "accelerate", "heron-blue", "23399A", "Quokka", "pelican-mark"]) {
      assert.ok(!text.includes(secret), `leaks ${secret}`);
    }
    assert.ok(!text.includes(String.fromCharCode(0x2014)));
  });
});

test("review.md carries goals and breaks but not decisions", opts, async () => {
  await withSite(async (cwd, browser) => {
    const m = await capture({ target: "./index.html", widths: [1440], cwd, browser });
    const text = await fs.readFile(path.join(m.dir, "review.md"), "utf8");
    assert.ok(text.includes("zebra-calm"));
    assert.ok(text.includes("orchid-trust"));
    assert.ok(text.includes("walrus-signup"));
    assert.ok(text.includes("A harbour master's handwritten logbook"));
    assert.match(text, /PA4/);
    assert.match(text, /trying/);
    assert.ok(!text.includes("because-builder-reason"));
    assert.ok(!text.includes("type scale ratio"));
    assert.ok(!/## Decisions/.test(text));
    assert.ok(text.includes(path.join(m.dir, "full-1440.png")));
    assert.ok(text.includes("First-look answers: first-look.json in this folder (written by record-first-look; review only after it exists)."));
    assert.ok(text.includes('"verdict": "redo|fix|approve", "idea": "shown|missing|none"'));
    assert.ok(text.includes(`"captureId": "${m.captureId}"`));
    assert.ok(!text.includes(String.fromCharCode(0x2014)));
  });
});

test("the review packet carries the rhythm map", opts, async () => {
  await withSite(async (cwd, browser) => {
    const m = await capture({ target: "./index.html", widths: [1440], cwd, browser });
    const text = await fs.readFile(path.join(m.dir, "review.md"), "utf8");
    assert.ok(text.includes("  - Do: walrus-signup\n  - Rhythm: breathe, steady, accelerate, climax\n"), text);
  });
});

test("capture copies the report of the same page", opts, async () => {
  await withSite(async (cwd, browser) => {
    const abs = path.join(cwd, "index.html");
    await checkDesign({ target: abs, widths: [1440], cwd, browser, areas: NOT_MOTION });
    const m = await capture({ target: abs, widths: [1440], cwd, browser });
    assert.equal(m.report, "report.json");
    const copy = JSON.parse(await fs.readFile(path.join(m.dir, "report.json"), "utf8"));
    assert.equal(copy.target, abs);
    const review = await fs.readFile(path.join(m.dir, "review.md"), "utf8");
    assert.ok(review.includes(path.join(m.dir, "report.json")));
  });
});

test("a capture of another page does not copy the report", opts, async () => {
  await withSite(async (cwd, browser) => {
    await fs.writeFile(path.join(cwd, "other.html"), "<h1>Other</h1>");
    await checkDesign({ target: path.join(cwd, "index.html"), widths: [1440], cwd, browser, areas: NOT_MOTION });
    const m = await capture({ target: "./other.html", widths: [1440], cwd, browser });
    assert.equal(m.report, null);
    await assert.rejects(fs.access(path.join(m.dir, "report.json")));
    const review = await fs.readFile(path.join(m.dir, "review.md"), "utf8");
    assert.ok(!review.includes("zebra-calm"));
  });
});

test("targetMtimeMs is set for a local file", opts, async () => {
  await withSite(async (cwd, browser) => {
    const file = path.join(cwd, "index.html");
    const m = await capture({ target: "./index.html", widths: [390], cwd, browser });
    assert.equal(m.targetFile, file);
    assert.equal(m.targetMtimeMs, (await fs.stat(file)).mtimeMs);
  });
});

test("capture of a missing file fails before any browser", async () => {
  const cwd = await tempSite();
  try {
    await assert.rejects(capture({ target: "./nope.html", cwd }), { code: "FILE_NOT_FOUND" });
    await assert.rejects(fs.access(path.join(cwd, ".lazuli")));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the blind first look sits in an opaque folder with neutral names", opts, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lz-test-"));
  const cwd = path.join(root, "calm-project");
  try {
    await fs.cp(FIXTURE, cwd, { recursive: true });
    await fs.rename(path.join(cwd, "index.html"), path.join(cwd, "zebra-calm-signup.html"));
    const lm = (await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8")).replace("./index.html", "./zebra-calm-signup.html");
    await fs.writeFile(path.join(cwd, "LAZULI.md"), lm);
    const m = await capture({ target: "./zebra-calm-signup.html", widths: [1440, 390], cwd, browser: await sharedBrowser() });
    assert.match(path.basename(m.blind.dir), /^lz-[0-9a-f]{12}$/);
    assert.equal(m.blind.token, path.basename(m.blind.dir).slice(3));
    assert.equal(path.dirname(m.blind.dir), os.tmpdir());
    assert.deepEqual((await fs.readdir(m.blind.dir)).sort(), ["1.png", "2.png", "first-look.md"]);
    const text = await fs.readFile(m.blind.prompt, "utf8");
    for (const leak of ["zebra", "calm", "signup", "calm-project", m.key, "lazuli", "captures"]) {
      assert.ok(!text.includes(leak), `prompt leaks ${leak}`);
      assert.ok(!m.blind.dir.includes(leak), `folder leaks ${leak}`);
    }
    const saved = JSON.parse(await fs.readFile(path.join(m.dir, "capture.json"), "utf8"));
    assert.equal(saved.blind.token, m.blind.token);
    assert.equal(saved.blind.dir, m.blind.dir);
    assert.equal(saved.captureId, m.captureId);
    assert.ok(!path.isAbsolute(saved.dir) && !path.isAbsolute(saved.targetFile));
    await fs.access(path.join(m.dir, "review.md"));
    await assert.rejects(fs.access(path.join(m.dir, "first-look.md")));
    await fs.rm(m.blind.dir, { recursive: true, force: true });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("two captures in the same millisecond get different folders", opts, async () => {
  await withSite(async (cwd, browser) => {
    const real = Date.now;
    Date.now = () => 1700000000000;
    try {
      const a = await capture({ target: "./index.html", widths: [390], cwd, browser });
      const b = await capture({ target: "./index.html", widths: [390], cwd, browser });
      assert.notEqual(a.captureId, b.captureId);
      assert.notEqual(a.dir, b.dir);
      await fs.rm(a.blind.dir, { recursive: true, force: true });
      await fs.rm(b.blind.dir, { recursive: true, force: true });
    } finally {
      Date.now = real;
    }
  });
});

test("repeated widths are captured once", opts, async () => {
  await withSite(async (cwd, browser) => {
    const m = await capture({ target: "./index.html", widths: [390, 1440, 390], cwd, browser });
    assert.deepEqual(m.widths, [390, 1440]);
    assert.deepEqual((await fs.readdir(m.blind.dir)).sort(), ["1.png", "2.png", "first-look.md"]);
  });
});

test("the blind folder is private to its owner", opts, async () => {
  await withSite(async (cwd, browser) => {
    const m = await capture({ target: "./index.html", widths: [390], cwd, browser });
    if (process.platform !== "win32") {
      assert.equal((await fs.stat(m.blind.dir)).mode & 0o777, 0o700);
    }
  });
});

test("the reviewer packet lists recorded tasks", opts, async () => {
  await withSite(async (cwd, browser) => {
    const map = stepMap(1, { url: "file:///c:/x/index.html", local: true, actions: [action("e1", { name: "PAGE-TEXT-NAME" })] });
    const older = await fakeTask(cwd, { taskId: "20261126T090000000Z", maps: [map] });
    const newer = await fakeTask(cwd, { taskId: "20261126T100000000Z", maps: [map] });
    const step = (over) => ({ step: 1, target: "./index.html", offered: 1, total: 1, chose: "e1", chosenName: "PAGE-TEXT-NAME", scrolled: false, considered: [], hesitated: false, hesitation: "", why: "w", ...over });
    await appendRecord({ cwd, kind: "task", data: { taskId: older.taskId, piece: "Home", task: "sign up", tester: "first tester", outcome: "stuck", reason: null, remembered: "the  long\nform", steps: [step({ hesitated: true, hesitation: "two buttons" })], counts: { steps: 1, hesitations: 1, scrolls: 0 } } });
    await appendRecord({ cwd, kind: "task", data: { taskId: newer.taskId, piece: "Home", task: "sign up", tester: "second tester", outcome: "stopped", reason: "a control on a site that is not local: the task does not click, type or submit here", remembered: "", steps: [step()], counts: { steps: 1, hesitations: 0, scrolls: 0 } } });
    // A task closed before any tester answered (map-page closes it): no blank Tester line.
    const bare = await fakeTask(cwd, { taskId: "20261126T110000000Z", maps: [map] });
    await appendRecord({ cwd, kind: "task", data: { taskId: bare.taskId, piece: "Home", task: "sign up", tester: "", outcome: "stopped", reason: "r", remembered: "", steps: [step()], counts: { steps: 1, hesitations: 0, scrolls: 0 } } });
    const m = await capture({ target: "./index.html", widths: [1440], cwd, browser });
    const text = await fs.readFile(path.join(m.dir, "review.md"), "utf8");
    assert.ok(text.includes("  - Tester: not given\n"), text);
    assert.ok(!/ {2}- Tester: \n/.test(text), text);
    const at = text.indexOf("## Simulated tasks");
    assert.ok(at > text.indexOf("## First look") && at < text.indexOf("## Verdict"), text);
    assert.ok(text.indexOf("second tester") < text.indexOf("first tester"), "newest first");
    assert.ok(text.includes('piece Home: "sign up"'), text);
    assert.ok(text.includes("  - Outcome: stopped (a control on a site that is not local: the task does not click, type or submit here)\n"), text);
    assert.ok(text.includes("  - Outcome: stuck\n"), text);
    assert.ok(text.includes("  - Counts: 1 step, 1 hesitation, 0 scrolls\n"), text);
    assert.ok(text.includes('  - Hesitations: step 1: "two buttons"\n'), text);
    assert.ok(text.includes('  - Remembered: "the long form"\n'), text);
    assert.ok(text.includes("  - Remembered: nothing\n"), text);
    assert.ok(!text.includes("PAGE-TEXT-NAME"), "page text stays out of the packet");
    const prompt = await fs.readFile(m.blind.prompt, "utf8");
    assert.ok(!prompt.includes("Simulated") && !prompt.includes("sign up") && !prompt.includes("tester"), prompt);
  });
});

test("a piece's packet carries its page report (text contrast) and its --asset report", opts, async () => {
  await withSite(async (cwd, browser) => {
    // Pale text on white: the page run's RV2 (text contrast, a WCAG norm) fails.
    await fs.writeFile(path.join(cwd, "og.html"), '<!doctype html><html><head><style>html,body{margin:0;background:#ffffff}p{color:#cccccc;font:32px sans-serif}</style></head><body><p>Pale text on the piece</p></body></html>');
    await fs.writeFile(path.join(cwd, "LAZULI.md"), ["# LAZULI", "", "## Goals", "", "- Piece: Open Graph", "  - Target: ./og.html", "  - Size: 1200x630", ""].join("\n"));
    const page = await checkDesign({ target: "./og.html", widths: [1200], areas: ["color", "typography"], cwd, browser });
    assert.ok(page.findings.some((f) => f.ruleId === "RV2" && f.level === "fail"), JSON.stringify(page.findings.map((f) => [f.ruleId, f.level])));
    await checkDesign({ asset: "./og.html", areas: ["graphic"], cwd, browser });
    const m = await capture({ target: "./og.html", widths: [390], cwd, browser });
    const text = await fs.readFile(path.join(m.dir, "review.md"), "utf8");
    assert.ok(text.includes(`Report: ${path.join(m.dir, "report.json")}`), text);
    assert.ok(text.includes(`Page report (text contrast and type, read before --asset): ${path.join(m.dir, "report-page.json")}`), text);
    const asset = JSON.parse(await fs.readFile(path.join(m.dir, "report.json"), "utf8"));
    assert.equal(asset.asset.kind, "piece");
    const kept = JSON.parse(await fs.readFile(path.join(m.dir, "report-page.json"), "utf8"));
    assert.ok(kept.findings.some((f) => f.ruleId === "RV2" && f.level === "fail"), JSON.stringify(kept.findings.map((f) => [f.ruleId, f.level])));
  });
});

test("a page's packet has no page report beside its own", opts, async () => {
  await withSite(async (cwd, browser) => {
    await checkDesign({ target: "./index.html", widths: [1440], areas: ["color"], cwd, browser });
    const m = await capture({ target: "./index.html", widths: [1440], cwd, browser });
    const text = await fs.readFile(path.join(m.dir, "review.md"), "utf8");
    assert.ok(!text.includes("Page report"), text);
    await assert.rejects(() => fs.access(path.join(m.dir, "report-page.json")));
  });
});

test("an SVG capture past its time cap is stopped with a note", opts, async () => {
  await withSite(async (cwd, browser) => {
    await fs.writeFile(path.join(cwd, "mark.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');
    await assert.rejects(
      () => realCapture({ target: "./mark.svg", widths: [390], cwd, browser, capMs: 1 }),
      (err) => err.message === "The SVG capture at 390 px did not finish within 0.001 s (a safety limit) and was stopped.",
    );
  });
});

test("the reviewer packet says when no task is recorded", opts, async () => {
  await withSite(async (cwd, browser) => {
    const m = await capture({ target: "./index.html", widths: [1440], cwd, browser });
    const text = await fs.readFile(path.join(m.dir, "review.md"), "utf8");
    assert.ok(text.includes("## Simulated tasks\n\nNo simulated task is recorded for this page.\n"), text);
  });
});

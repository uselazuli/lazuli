import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatReport } from "../src/report/format.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { MEASURERS } from "../src/measure/registry.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { NOT_MOTION } from "./helpers/areas.mjs";

async function goalsSite(targetLine) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-goals-"));
  await fs.copyFile(fileURLToPath(new URL("./fixtures/pages/defects.html", import.meta.url)), path.join(cwd, "defects.html"));
  await fs.writeFile(
    path.join(cwd, "LAZULI.md"),
    `## Mode\ndirector\n\n## Goals\n- Piece: Home\n  - Target: ${targetLine}\n  - Understand: what it sells\n  - Feel: calm\n  - Do: sign up\n`,
  );
  return cwd;
}

test("the report shows the goals whose Target is this page", { skip: noBrowser }, async () => {
  const cwd = await goalsSite("./defects.html");
  try {
    const target = path.join(cwd, "defects.html");
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    assert.equal(result.goals.length, 1);
    assert.equal(result.unmatchedGoals, 0);
    assert.equal(result.mode, "director");
    assert.equal(result.hasLazuliMd, true);
    const out = formatReport(result);
    assert.ok(out.includes("Mode: director"), out);
    assert.ok(out.includes("Goals for this page and their recorded check:"), out);
    assert.ok(!out.includes("does not measure them yet"), out);
    assert.ok(out.includes("  Home: understand what it sells; feel calm; do sign up [not-checked]"), out);
    assert.deepEqual(result.effects.map((e) => [e.piece, e.status]), [["Home", "not-checked"]]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("goals for another page are counted, not shown", { skip: noBrowser }, async () => {
  const cwd = await goalsSite("./other.html");
  try {
    const target = path.join(cwd, "defects.html");
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    assert.equal(result.goals.length, 0);
    assert.equal(result.unmatchedGoals, 1);
    assert.ok(formatReport(result).includes("none with a Target equal to this page"));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a declared break on a hint shows as break, and a norm stays a fail", { skip: noBrowser }, async () => {
  const cwd = await goalsSite("./defects.html");
  try {
    const target = path.join(cwd, "defects.html");
    const probe = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    const hintId = probe.findings.find((f) => f.level === "hint")?.ruleId;
    assert.ok(hintId, "defects.html should give at least one hint");
    const brk = (rule) => `- Rule: ${rule}\n  - Piece: Home\n  - Effect: Intended.\n  - Check: Ask people.\n  - Status: kept\n`;
    await fs.appendFile(path.join(cwd, "LAZULI.md"), `\n## Breaks\n${brk(hintId)}${brk("RV2")}`);
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    assert.ok(result.findings.some((f) => f.ruleId === hintId && f.level === "break"));
    assert.ok(result.findings.some((f) => f.ruleId === "RV2" && f.level === "fail"));
    assert.ok(result.breaks.some((b) => b.rule === hintId));
    assert.ok(!result.breaks.some((b) => b.rule === "RV2"));
    assert.match(formatReport(result), /\n {2}break {2}/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("formatReport lists parser problems and counts breaks in the top line", () => {
  const findings = [{ ruleId: "PA4", area: "color", level: "break", width: 1440, message: "Declared break (kept): x Check: y", evidence: [] }];
  const out = formatReport({ findings, measures: [], hasLazuliMd: true, mode: null, goals: [], unmatchedGoals: 2, breaks: [], problems: ["Mode must be director or delegate"] });
  assert.match(out, /^Lazuli design check: 0 fail, 0 hint, 0 pass, 1 break/);
  assert.ok(out.includes("LAZULI.md has 2 goals, none with a Target equal to this page."), out);
  assert.ok(out.includes("LAZULI.md problems:\n  - Mode must be director or delegate"), out);
  assert.ok(!out.includes("Mode:"), out);
  assert.ok(out.includes("  break  PA4"), out);
});

test("an area whose measurer failed says so instead of counting it as measured", () => {
  const areas = [{ area: "color", title: "Color", rules: 4, measured: 1, failed: ["weight"] }];
  const out = formatReport({ findings: [], areas, measures: [], hasLazuliMd: true });
  assert.ok(out.includes("Color: 0 fail, 0 hint, 0 pass (1 of 4 rules measured here; weight measurer failed, see notes;"), out);
  const none = formatReport({ findings: [], areas: [{ area: "color", title: "Color", rules: 4, measured: 0, failed: ["color"] }], measures: [], hasLazuliMd: true });
  assert.ok(none.includes("Color: color measurer failed, see notes."), none);
  assert.ok(!none.includes("not measured"), none);
});

test("checkDesign marks the area whose measurer threw", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-failarea-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    const weight = { name: "weight", scope: "page", ids: ["weight.order"], run: async () => { throw new Error("boom"); }, evaluators: {} };
    const ok = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [MEASURERS[0], weight] });
    const color = result.areas.find((a) => a.area === "color");
    assert.deepEqual(color.failed, ["weight"]);
    const served = (await loadKit({ dirs: [KIT_RULES_DIR] })).rules.filter((r) => r.area === "color" && weight.ids.includes(r.measure)).length;
    assert.ok(served > 0);
    assert.equal(color.measured, ok.areas.find((a) => a.area === "color").measured - served);
    assert.ok(formatReport(result).includes("weight measurer failed, see notes;"));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("an area with a failed measurer still prints its findings", () => {
  const areas = [{ area: "color", title: "Color", rules: 2, measured: 0, failed: ["weight"] }];
  const findings = [{ ruleId: "PA11", area: "color", level: "hint", width: 1440, message: "Main action is low.", evidence: [] }];
  const out = formatReport({ findings, areas, measures: [], hasLazuliMd: true });
  assert.ok(out.includes("weight measurer failed, see notes"), out);
  assert.ok(out.includes("PA11  Main action is low."), out);
  assert.ok(out.includes("1 hint"), out);
});

test("a measurer that throws at one width keeps the other width's findings in the report", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-halffail-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    const real = MEASURERS.find((m) => m.name === "weight");
    const flaky = {
      ...real,
      run: async (page, ctx) => {
        if (ctx.width === 390) throw new Error("boom");
        return real.run(page, ctx);
      },
    };
    const result = await checkDesign({ target, widths: [1440, 390], cwd, browser: await sharedBrowser(), measurers: [flaky], areas: ["color"] });
    assert.deepEqual(result.areas[0].failed, ["weight"]);
    assert.ok(result.findings.some((f) => f.width === 1440 && f.ruleId === "PA11"));
    const out = formatReport(result);
    assert.ok(out.includes("weight measurer failed, see notes"), out);
    assert.ok(out.includes("PA11"), out);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("formatReport prints breaks not applied", () => {
  const out = formatReport({
    findings: [],
    measures: [],
    hasLazuliMd: true,
    goals: [{ piece: "Home", understand: "", feel: "", do: "" }],
    unappliedBreaks: [{ rule: "PA44", piece: "Home", reason: "unknown rule id" }, { rule: "RV2", piece: "Home", reason: "a norm is never waived" }],
  });
  assert.ok(out.includes("Breaks not applied:\n  PA44 on Home: unknown rule id\n  RV2 on Home: a norm is never waived"), out);
  assert.ok(out.indexOf("  Home: understand") < out.indexOf("Breaks not applied:"), out);
  assert.ok(!formatReport({ findings: [], measures: [], hasLazuliMd: true }).includes("Breaks not applied"));
});

test("--area does not list a break whose rule belongs to an area that was not selected", { skip: noBrowser }, async () => {
  const cwd = await goalsSite("./defects.html");
  try {
    const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
    const other = kit.rules.find((r) => r.area === "typography" && r.origin !== "norm").id;
    await fs.appendFile(path.join(cwd, "LAZULI.md"), `\n## Breaks\n- Rule: ${other}\n  - Piece: Home\n  - Effect: e\n  - Check: c\n  - Status: kept\n`);
    const target = path.join(cwd, "defects.html");
    const some = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: ["color"] });
    assert.deepEqual(some.unappliedBreaks, []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("formatReport shows each goal's recorded status and review verdict", () => {
  const goals = [
    { piece: "Home", understand: "a", feel: "b", do: "c" },
    { piece: "Pricing", understand: "a", feel: "b", do: "c" },
    { piece: "Footer", understand: "a", feel: "b", do: "c" },
  ];
  const effects = [
    { piece: "Home", target: "./i.html", status: "met", verdict: "approve", reviewedAt: "2026-11-26T10:00:00.000Z" },
    { piece: "Pricing", target: "./i.html", status: "stale", verdict: "fix", reviewedAt: "2026-11-26T10:00:00.000Z" },
  ];
  const out = formatReport({ findings: [], measures: [], hasLazuliMd: true, goals, effects });
  assert.ok(out.includes("  Home: understand a; feel b; do c [met], review approve"), out);
  assert.ok(out.includes("  Pricing: understand a; feel b; do c [stale], review fix"), out);
  assert.ok(/^  Footer: understand a; feel b; do c$/m.test(out), out);
});

test("the report prints the rhythm under the goal", () => {
  const goals = [
    { piece: "Home", understand: "a", feel: "b", do: "c", rhythm: ["breathe", "steady", "climax"] },
    { piece: "Pricing", understand: "a", feel: "b", do: "c", rhythm: null },
  ];
  const out = formatReport({ findings: [], measures: [], hasLazuliMd: true, goals, effects: [] });
  assert.ok(/^  Home: understand a; feel b; do c\n    Rhythm: breathe, steady, climax\n  Pricing: understand a; feel b; do c$/m.test(out), out);
  assert.equal(out.match(/Rhythm:/g).length, 1, out);
});

test("the report prints the Rhythm up to lines under the plain one", () => {
  const goals = [{ piece: "Home", understand: "a", feel: "b", do: "c", rhythm: ["climax"], rhythmByWidth: [{ upTo: 640, beats: ["steady", "climax"] }, { upTo: 1024, beats: ["climax", "steady"] }] }];
  const out = formatReport({ findings: [], measures: [], hasLazuliMd: true, goals, effects: [] });
  assert.ok(/^  Home: understand a; feel b; do c\n    Rhythm: climax\n    Rhythm up to 640: steady, climax\n    Rhythm up to 1024: climax, steady$/m.test(out), out);
});

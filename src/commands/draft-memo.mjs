import fs from "node:fs/promises";
import path from "node:path";
import { isOptionsGoal, readLazuliMd } from "../project/lazuli-md.mjs";
import { gateStatus } from "../project/gate.mjs";
import { matchGoals, sameTarget } from "../project/match.mjs";
import { readRecords } from "../project/records.mjs";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";
import { NoLazuliMdError } from "./check-goals.mjs";

const norm = (s) => String(s ?? "").trim().toLowerCase();

const BUILDER_LABEL = "Logged by the builder (not checked by the reviewer):";

// The latest check-design report (.lazuli/report.json): its target and the ids of the rules that fail in it.
// No report, or one that cannot be read, gives null.
async function latestReport(cwd) {
  try {
    const parsed = JSON.parse((await fs.readFile(path.join(cwd, ".lazuli", "report.json"), "utf8")).replace(/^﻿/, ""));
    if (typeof parsed?.target !== "string" || !Array.isArray(parsed.findings)) {
      return null;
    }
    return { target: parsed.target, failed: new Set(parsed.findings.filter((f) => f?.level === "fail").map((f) => norm(f.ruleId))) };
  } catch {
    return null;
  }
}

// Quotes the first look recorded for the capture of the page's latest review. A review with no first look is a gap.
async function firstLookOf(cwd, target) {
  const records = await readRecords(cwd, target);
  const review = [...records].reverse().find((r) => r.kind === "review");
  if (!review) {
    return { lines: [], gap: null };
  }
  if (review.data?.verdict === "pending") {
    return { lines: [], gap: `The review is pending (${review.data.reason}); no first look or review was run.` };
  }
  const look = [...records].reverse().find((r) => r.kind === "first-look" && r.captureId === review.captureId);
  if (!look) {
    return { lines: [], gap: "No first look recorded for the reviewed capture." };
  }
  const answers = [...(look.data?.answers ?? [])].sort((a, b) => a.width - b.width);
  return { lines: answers.map((a) => `First look (${look.data.reader}, ${a.width} px): about ${a.about}; main action ${a.mainAction}; feeling ${a.feeling}`), gap: null };
}

// The evidence for explain-decisions: what LAZULI.md and the records say, per goal, with every hole listed under Gaps.
// It reads only; every date comes from a record, never from now, so the same inputs give the same text.
// What the reviewer judged is stated as the reviewer's; decisions and breaks are the builder's own log and are labeled so.
export async function draftMemo({ cwd = process.cwd(), target } = {}) {
  const root = path.resolve(cwd);
  const md = await readLazuliMd(root);
  if (md === null) {
    throw new NoLazuliMdError();
  }
  const kit = await loadKit({
    dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR],
    projectDir: path.join(root, ".lazuli", "rules"),
  });
  const ruleOf = (id) => kit.rules.find((r) => norm(r.id) === norm(id)) ?? null;
  const gate = await gateStatus({ cwd: root, md, ...(target ? { target } : {}) });
  const wanted = target ? matchGoals(md, target, root) : md.goals;
  const allPieces = new Set(md.goals.map((g) => norm(g.piece)));

  const gaps = [];
  const report = await latestReport(root);
  // True when the latest check-design report is of a page of this piece and fails this rule.
  const reportFails = (piece, rule) =>
    report !== null &&
    report.failed.has(norm(rule)) &&
    md.goals.some((g) => norm(g.piece) === norm(piece) && g.target && sameTarget(report.target, g.target, root));
  // Every problem of every decision, in LAZULI.md order. A decision with any problem is not printed as a fact.
  const printable = new Set();
  for (const d of md.decisions) {
    const before = gaps.length;
    if (!allPieces.has(norm(d.piece))) {
      gaps.push(`Decision "${d.decision}": "${d.piece}" is not a goal.`);
    }
    if (d.action !== "none" && !ruleOf(d.rule)) {
      gaps.push(`Decision "${d.decision}": unknown rule ${d.rule}.`);
    }
    if (d.action === "broken" && !md.breaks.some((b) => b.status === "kept" && norm(b.rule) === norm(d.rule) && norm(b.piece) === norm(d.piece))) {
      gaps.push(`Decision "${d.decision}": ${d.rule} is marked broken but no kept break for ${d.rule} on ${d.piece} is logged.`);
    }
    if (d.action === "followed" && reportFails(d.piece, d.rule)) {
      gaps.push(`Decision "${d.decision}": ${d.rule} is marked followed but check-design reports a fail for ${d.rule}.`);
    }
    if (d.action === "accepted" && reportFails(d.piece, d.rule)) {
      gaps.push(`Decision "${d.decision}": ${d.rule} is marked accepted but check-design reports a fail for ${d.rule}.`);
    }
    if (gaps.length === before) {
      printable.add(d);
    }
  }
  // Every break on a piece that is not a goal, and every break whose rule does not exist, once.
  const unknownBreaks = new Set();
  for (const b of md.breaks) {
    if (b.status === "superseded") {
      continue;
    }
    if (!allPieces.has(norm(b.piece))) {
      gaps.push(`Break "${b.rule}" on ${b.piece}: "${b.piece}" is not a goal.`);
    } else if (!ruleOf(b.rule)) {
      unknownBreaks.add(b);
      gaps.push(`Break "${b.rule}" on ${b.piece}: unknown rule.`);
    }
  }
  if (target && wanted.length === 0) {
    gaps.push(...gate.items.filter((i) => i.startsWith("No goal in LAZULI.md has this Target")));
  }

  const out = ["# Decisions", "", `Idea: ${md.idea ?? "not declared"}`];
  const donePieces = new Set();
  for (const goal of wanted) {
    const piece = norm(goal.piece);
    const first = !donePieces.has(piece);
    donePieces.add(piece);
    const checked = gate.goals.find((g) => norm(g.piece) === piece && g.target === goal.target);
    out.push("", `## ${goal.piece}`, "", `Goal: understand ${goal.understand}; feel ${goal.feel}; do ${goal.do}`);
    let check = `Recorded check: ${checked?.status ?? "not-checked"}`;
    if (checked?.verdict && checked.reviewedAt) {
      check += `, review ${checked.verdict} by ${checked.reviewer ?? "unknown reviewer"} on ${checked.reviewedAt.slice(0, 10)}`;
    }
    out.push(check);
    // An options goal is a glob, not a page with records of its own.
    if (goal.target && !isOptionsGoal(goal)) {
      const look = await firstLookOf(root, goal.target);
      out.push(...look.lines);
      if (look.gap) {
        gaps.push(`${goal.piece}: ${look.gap}`);
      }
    }

    if (first) {
      const own = md.decisions.filter((d) => norm(d.piece) === piece);
      const keptBreaks = md.breaks.filter((b) => norm(b.piece) === piece && b.status === "kept" && !unknownBreaks.has(b));
      for (const d of own.filter((x) => printable.has(x))) {
        const rule = d.action === "none" ? null : ruleOf(d.rule);
        const line = rule === null ? [] : [d.action === "accepted" ? `Hint left open on purpose: ${rule.id} (${rule.name})` : `Rule: ${rule.id} (${rule.name}) ${d.action}`];
        out.push("", `### ${d.decision}`, BUILDER_LABEL, `Goal: ${d.goal}`, ...line, `Measure: ${d.measure}`);
      }
      for (const b of keptBreaks) {
        const rule = ruleOf(b.rule);
        out.push("", `### Rule broken on purpose: ${rule.id} (${rule.name})`, BUILDER_LABEL, `Effect: ${b.effect}`, `Check: ${b.check}`);
      }
      const undone = md.breaks.filter((b) => norm(b.piece) === piece && b.status === "reverted" && !unknownBreaks.has(b));
      if (undone.length > 0) {
        out.push("", BUILDER_LABEL);
        for (const b of undone) {
          const rule = ruleOf(b.rule);
          out.push(`Tried and undone: ${rule.id} (${rule.name}), ${b.effect}`);
        }
      }
      if (own.length === 0) {
        gaps.push(`${goal.piece}: no decision is logged.`);
      }
    }
    if (checked && checked.status !== "met" && checked.status !== "options") {
      gaps.push(`${goal.piece}: the effect is ${checked.status}, not met.`);
    }
  }

  out.push("", "## Gaps", "");
  out.push(...(gaps.length > 0 ? gaps.map((g) => `- ${g}`) : ["None."]));
  return { text: `${out.join("\n")}\n`, gaps };
}

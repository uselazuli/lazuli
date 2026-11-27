import { readFile, writeFile, access, rename, rm, mkdir } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";
import { parseLazuliMd } from "../project/lazuli-md.mjs";
import { writeBreak, writeDecision, LogInputError } from "../project/log.mjs";
import { RecordError, findCapture, readRecords, withLock, writeFileAtomic } from "../project/records.mjs";

export class RecordInputError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "RecordInputError";
    this.code = "RECORD_INPUT";
    this.problems = problems;
  }
}

const collapse = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const norm = (s) => collapse(s).toLowerCase();
const REFUSED = "Nothing was written: the change would alter other entries.";

// The same file readLazuliMd reads: LAZULI.md first, then lazuli.md.
async function findFile(cwd) {
  for (const name of ["LAZULI.md", "lazuli.md"]) {
    try {
      await access(path.join(cwd, name));
      return path.join(cwd, name);
    } catch {
      // try the next name
    }
  }
  throw new RecordInputError(["No LAZULI.md here. Run lazuli start-project first."]);
}

// Strict UTF-8 that keeps a BOM in the text, so what is written back is what was read.
async function readText(file) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(file));
  } catch (err) {
    if (err instanceof TypeError) {
      throw new RecordInputError(["LAZULI.md is not UTF-8; nothing was written."]);
    }
    throw err;
  }
}

async function prepare({ cwd, piece, rule }) {
  const file = await findFile(cwd);
  const text = await readText(file);
  const goals = parseLazuliMd(text).goals;
  const goal = goals.find((g) => norm(g.piece) === norm(piece));
  if (!goal) {
    throw new RecordInputError([`Piece "${piece}" is not a goal in LAZULI.md. Goals: ${goals.length > 0 ? goals.map((g) => g.piece).join(", ") : "none"}.`]);
  }
  const kit = await loadKit({
    dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR],
    projectDir: path.join(cwd, ".lazuli", "rules"),
  });
  const known = kit.rules.find((r) => norm(r.id) === norm(rule));
  if (!known) {
    throw new RecordInputError([`Unknown rule ${rule}.`]);
  }
  return { file, text, goal, known };
}

// Everything the person had, except the entry being written, must read the same from the new text,
// and the entry itself must read back with the given values and its other fields as they were.
function safe(before, after, kind, isTarget, expected) {
  const other = kind === "breaks" ? "decisions" : "breaks";
  if (
    !isDeepStrictEqual(before.goals, after.goals) ||
    !isDeepStrictEqual(before[other], after[other]) ||
    before.mode !== after.mode ||
    before.idea !== after.idea ||
    !isDeepStrictEqual(before[kind].filter((e) => !isTarget(e)), after[kind].filter((e) => !isTarget(e)))
  ) {
    return false;
  }
  const was = before[kind].filter(isTarget);
  const now = after[kind].filter(isTarget);
  if (now.length !== Math.max(was.length, 1) || !expected(now[0], was[0])) {
    return false;
  }
  return isDeepStrictEqual(was.slice(1), now.slice(1));
}

// Writes next to the file and renames over it, so a failed write never leaves a half file.
async function replaceFile(file, next) {
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    await writeFile(tmp, next);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
  try {
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true });
    if (err?.code !== "EPERM" && err?.code !== "EBUSY") {
      throw err;
    }
    await writeFile(file, next);
  }
}

async function commit({ file, text, next, kind, isTarget, expected, beforeWrite }) {
  const copies = parseLazuliMd(text)[kind].filter(isTarget).length;
  if (!safe(parseLazuliMd(text), parseLazuliMd(next), kind, isTarget, expected)) {
    throw new RecordInputError([REFUSED]);
  }
  if (beforeWrite) {
    await beforeWrite();
  }
  if (next !== text) {
    await replaceFile(file, next);
  }
  return copies;
}

function guard(fn) {
  try {
    return fn();
  } catch (err) {
    throw err instanceof LogInputError ? new RecordInputError(err.problems) : err;
  }
}

// .lazuli/breaks.json: when each break was last set by record-break with a status other than kept.
// { "breaks": { "<rule>|<piece>": "<ISO time>" } }, keys lower case. A file that cannot be read holds no times.
const stampsFile = (cwd) => path.join(path.resolve(cwd), ".lazuli", "breaks.json");
const stampKey = (rule, piece) => `${norm(rule)}|${norm(piece)}`;

async function readStamps(cwd) {
  try {
    const parsed = JSON.parse((await readFile(stampsFile(cwd), "utf8")).replace(/^﻿/, ""));
    return parsed?.breaks !== null && typeof parsed?.breaks === "object" && !Array.isArray(parsed.breaks) ? parsed.breaks : {};
  } catch {
    return {};
  }
}

async function stampBreak(cwd, rule, piece) {
  const file = stampsFile(cwd);
  await mkdir(path.dirname(file), { recursive: true });
  await withLock(file, async () => {
    const breaks = { ...(await readStamps(cwd)), [stampKey(rule, piece)]: new Date().toISOString() };
    await writeFileAtomic(file, JSON.stringify({ breaks }, null, 2));
  });
}

// A break becomes kept only after the separate reviewer has seen its declared effect: the latest review of a page
// of the piece judged the piece, on a capture taken after the break was last set. The builder never confirms it alone.
async function assertReviewed({ cwd, goals, rule, piece, was, given }) {
  const refuse = (why) => {
    throw new RecordError([`Break ${rule} on ${piece} cannot be kept yet: ${why}`]);
  };
  if (!was) {
    refuse("record it with --status trying first, then review the page with review-design.");
  }
  const changes = ["effect", "check"].filter((k) => given[k] !== undefined && norm(given[k]) !== norm(was[k]));
  if (changes.length > 0) {
    refuse(`the ${changes.join(" and ")} would change. Record the change with --status trying, then review the page again with review-design.`);
  }
  if (was.status === "kept") {
    return;
  }
  if (was.status === "reverted") {
    refuse("it is reverted. Set it to trying again with record-break --status trying, then review the page with review-design.");
  }
  const at = Date.parse((await readStamps(cwd))[stampKey(rule, piece)]);
  if (Number.isNaN(at)) {
    refuse("Lazuli has no record of when this break was last set. Run record-break again with --status trying, then review the page with review-design.");
  }
  const pages = goals.filter((g) => norm(g.piece) === norm(piece) && g.target);
  if (pages.length === 0) {
    refuse(`"${piece}" has no Target, so no review can check the declared effect. Add a Target with set-goals, or revert the break.`);
  }
  for (const g of pages) {
    const review = [...(await readRecords(cwd, g.target))].reverse().find((r) => r.kind === "review");
    const judged = (review?.data?.goals ?? []).find((j) => norm(j.piece) === norm(piece));
    if (!judged) {
      continue;
    }
    const manifest = await findCapture(cwd, review.captureId);
    if (manifest && Date.parse(manifest.capturedAt) > at) {
      // The review that counts must not reject the piece.
      if (review.data.verdict === "redo") {
        refuse("the latest review of this piece has verdict redo. Act on it and review again, or revert the break.");
      }
      const missed = ["understand", "feel", "do"].filter((k) => judged[k] === "missed");
      if (missed.length > 0) {
        refuse(`the latest review judged ${missed.join(", ")} missed for this piece. Act on it and review again, or revert the break.`);
      }
      return;
    }
  }
  refuse("no review of this piece was recorded on a capture taken after the break was last set. Run review-design (check-design, capture, first look, record-review), then keep the break or revert it.");
}

export async function recordBreak({ cwd = process.cwd(), rule, piece, effect, check, status }) {
  const { file, text, goal, known } = await prepare({ cwd, piece, rule });
  if (known.origin === "norm") {
    throw new RecordInputError([`${known.id} is a norm and cannot be broken. Fix it instead.`]);
  }
  const given = { rule: known.id, piece: goal.piece, status, ...(effect !== undefined ? { effect } : {}), ...(check !== undefined ? { check } : {}) };
  const next = guard(() => writeBreak(text, given));
  const isTarget = (b) => norm(b.rule) === norm(known.id) && norm(b.piece) === norm(goal.piece);
  const keeping = String(status ?? "").trim() === "kept";
  if (keeping) {
    const md = parseLazuliMd(text);
    await assertReviewed({ cwd, goals: md.goals, rule: known.id, piece: goal.piece, was: md.breaks.find(isTarget), given });
  }
  const copies = await commit({
    file,
    text,
    next,
    kind: "breaks",
    isTarget,
    expected: (now, was) =>
      ["effect", "check", "status"].every((k) => (k in given ? norm(now[k]) === norm(given[k]) : was !== undefined && now[k] === was[k])) &&
      (was === undefined || now.piece === was.piece),
    // Stamped before LAZULI.md is written: a write that fails after it only asks for a newer review.
    beforeWrite: keeping ? undefined : () => stampBreak(cwd, known.id, goal.piece),
  });
  const notes = copies > 1 ? [`Another entry for ${known.id} on ${goal.piece} was left as it was.`] : [];
  return { path: file, rule: known.id, piece: goal.piece, status, notes };
}

export async function recordDecision({ cwd = process.cwd(), decision, piece, goal: served, rule, measure }) {
  const match = /^(\S+)\s+(followed|broken)$/i.exec(String(rule ?? "").trim());
  if (!match) {
    throw new RecordInputError(['--rule needs a rule id and followed or broken, for example "PA4 followed".']);
  }
  const { file, text, goal, known } = await prepare({ cwd, piece, rule: match[1] });
  const action = match[2].toLowerCase();
  const given = { decision, piece: goal.piece, goal: served, rule: `${known.id} ${action}`, measure };
  const next = guard(() => writeDecision(text, given));
  const copies = await commit({
    file,
    text,
    next,
    kind: "decisions",
    isTarget: (d) => norm(d.decision) === norm(decision) && norm(d.piece) === norm(goal.piece),
    expected: (now) => norm(now.goal) === norm(served) && now.rule === known.id && now.action === action && norm(now.measure) === norm(measure),
  });
  const notes = copies > 1 ? [`Another entry for decision "${decision}" on ${goal.piece} was left as it was.`] : [];
  return { path: file, decision, piece: goal.piece, notes };
}

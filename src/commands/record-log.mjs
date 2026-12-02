import { readFile, writeFile, access, rename, rm, mkdir } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";
import { isOptionsGoal, parseLazuliMd } from "../project/lazuli-md.mjs";
import { entryTargetForm, matchGoals, sameEntryTarget } from "../project/match.mjs";
import { writeBreak, writeDecision, writeLibrary, writeReference, LogInputError } from "../project/log.mjs";
import { classifyLicense, isUnknownLicense, loadLicensePolicy } from "../project/licenses.mjs";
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

// --target names one file: a glob is refused (it would match only its own text and never apply).
function oneFile(target, cwd) {
  if (target === undefined) {
    return undefined;
  }
  if (String(target).includes("*")) {
    throw new RecordInputError([`--target takes one file, not a glob: ${String(target).trim()}.`]);
  }
  return entryTargetForm(target, cwd);
}

// asWritten: --target as the person wrote it, for the messages.
async function prepare({ cwd, piece, rule, target, asWritten = target }) {
  const file = await findFile(cwd);
  const text = await readText(file);
  const md = parseLazuliMd(text);
  const goals = md.goals;
  const goal = goals.find((g) => norm(g.piece) === norm(piece));
  if (!goal) {
    throw new RecordInputError([`Piece "${piece}" is not a goal in LAZULI.md. Goals: ${goals.length > 0 ? goals.map((g) => g.piece).join(", ") : "none"}.`]);
  }
  // A Target names one file of the piece: an exact Target of the goal or a file its glob covers.
  if (target !== undefined && !matchGoals(md, target, path.resolve(cwd)).some((g) => norm(g.piece) === norm(goal.piece))) {
    throw new RecordInputError([`--target ${String(asWritten).trim()} is not covered by the goal "${goal.piece}".`]);
  }
  const kit = await loadKit({
    dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR],
    projectDir: path.join(cwd, ".lazuli", "rules"),
  });
  if (rule === null) {
    return { file, text, goal, known: null, kit };
  }
  const known = kit.rules.find((r) => norm(r.id) === norm(rule));
  if (!known) {
    throw new RecordInputError([`Unknown rule ${rule}.`]);
  }
  return { file, text, goal, known, kit };
}

// Everything the person had, except the entry being written, must read the same from the new text,
// and the entry itself must read back with the given values and its other fields as they were.
export function safe(before, after, kind, isTarget, expected) {
  const others = ["breaks", "decisions", "libraries", "references"].filter((k) => k !== kind);
  if (
    !isDeepStrictEqual(before.goals, after.goals) ||
    others.some((other) => !isDeepStrictEqual(before[other], after[other])) ||
    before.mode !== after.mode ||
    before.idea !== after.idea ||
    before.moodboard !== after.moodboard ||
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
const stampKey = (rule, piece, target) => `${norm(rule)}|${norm(piece)}${target ? `|${norm(target)}` : ""}`;

async function readStamps(cwd) {
  try {
    const parsed = JSON.parse((await readFile(stampsFile(cwd), "utf8")).replace(/^﻿/, ""));
    return parsed?.breaks !== null && typeof parsed?.breaks === "object" && !Array.isArray(parsed.breaks) ? parsed.breaks : {};
  } catch {
    return {};
  }
}

async function stampBreak(cwd, rule, piece, target) {
  const file = stampsFile(cwd);
  await mkdir(path.dirname(file), { recursive: true });
  await withLock(file, async () => {
    const breaks = { ...(await readStamps(cwd)), [stampKey(rule, piece, target)]: new Date().toISOString() };
    await writeFileAtomic(file, JSON.stringify({ breaks }, null, 2));
  });
}

// A break becomes kept only after the separate reviewer has seen its declared effect: the latest review of a page
// of the piece judged the piece, on a capture taken after the break was last set. The builder never confirms it alone.
async function assertReviewed({ cwd, goals, rule, piece, target, was, given }) {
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
  if (was.status === "superseded") {
    refuse("it is superseded. Set it to trying again with record-break --status trying, then review the page with review-design.");
  }
  if (was.status === "reverted") {
    refuse("it is reverted. Set it to trying again with record-break --status trying, then review the page with review-design.");
  }
  const at = Date.parse((await readStamps(cwd))[stampKey(rule, piece, target)]);
  if (Number.isNaN(at)) {
    refuse("Lazuli has no record of when this break was last set. Run record-break again with --status trying, then review the page with review-design.");
  }
  // A break on one file is reviewed on that file; an options goal is never a page that a review counts for.
  const pages = target ? [{ target }] : goals.filter((g) => norm(g.piece) === norm(piece) && g.target && !isOptionsGoal(g));
  if (pages.length === 0) {
    const options = goals.filter((g) => norm(g.piece) === norm(piece) && isOptionsGoal(g)).map((g) => g.target);
    if (options.length > 0) {
      refuse(`"${piece}" covers option files (${options.join(", ")}); a break on it is kept per file: give --target <option file>.`);
    }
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

// What a break on one id must hold before anything is written: a known rule that is not a norm, and for kept a review.
async function checkBreak({ cwd, rule, piece, target, targetArg, status, effect, check }) {
  const base = await prepare({ cwd, piece, rule, target, asWritten: targetArg });
  const { text, goal, known } = base;
  if (known.origin === "norm") {
    throw new RecordInputError([`${known.id} is a norm and cannot be broken. Fix it instead.`]);
  }
  const given = { rule: known.id, piece: goal.piece, ...(target !== undefined ? { target } : {}), status, ...(effect !== undefined ? { effect } : {}), ...(check !== undefined ? { check } : {}) };
  const next = guard(() => writeBreak(text, given, { sameTarget: (a, b) => sameEntryTarget(a, b, cwd) }));
  const isTarget = (b) => norm(b.rule) === norm(known.id) && norm(b.piece) === norm(goal.piece) && sameEntryTarget(b.target, target, cwd);
  const keeping = String(status ?? "").trim() === "kept";
  if (keeping) {
    const md = parseLazuliMd(text);
    await assertReviewed({ cwd, goals: md.goals, rule: known.id, piece: goal.piece, target, was: md.breaks.find(isTarget), given });
  }
  return { ...base, given, next, isTarget, keeping };
}

// Retiring a break: the entry must already exist for this rule, piece and target. The piece may have no goal any more,
// so the goal and the rule are not looked up; only the status changes, with no review and no stamp.
async function supersedeOne({ cwd, rule, piece, target, targetArg }) {
  const file = await findFile(cwd);
  const text = await readText(file);
  const was = parseLazuliMd(text).breaks.find((b) => norm(b.rule) === norm(rule) && norm(b.piece) === norm(piece) && sameEntryTarget(b.target, target, cwd));
  if (!was) {
    throw new RecordInputError([`No break ${rule} on ${piece} to supersede.`]);
  }
  const isTarget = (b) => norm(b.rule) === norm(was.rule) && norm(b.piece) === norm(was.piece) && sameEntryTarget(b.target, target, cwd);
  return { file, isTarget, rule: was.rule, piece: was.piece };
}

async function breakOne(args) {
  const { cwd, status, target } = args;
  const { file, text, goal, known, given, next, isTarget, keeping } = await checkBreak(args);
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
    beforeWrite: keeping ? undefined : () => stampBreak(cwd, known.id, goal.piece, target),
  });
  const notes = copies > 1 ? [`Another entry for ${known.id} on ${goal.piece} was left as it was.`] : [];
  return { path: file, rule: known.id, piece: goal.piece, status, notes };
}

// One entry per id of a comma list. Every id is checked before the first is written, so a bad id writes nothing.
// A rule that shares its measure with kit rules outside the list reports the same finding under them: they are named.
export async function recordBreak({ cwd = process.cwd(), rule, piece, target: targetArg, effect, check, status }) {
  const target = oneFile(targetArg, cwd);
  // One entry per id, however it is written: pa11,PA11 is one id.
  const ids = String(rule ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s, i, all) => s !== "" && all.findIndex((x) => norm(x) === norm(s)) === i);
  if (ids.length === 0) {
    throw new RecordInputError(["--rule needs a rule id."]);
  }
  if (String(status ?? "").trim() === "superseded") {
    if (effect !== undefined || check !== undefined) {
      throw new RecordInputError(["--status superseded changes only the status; give no --effect or --check."]);
    }
    const planned = [];
    for (const id of ids) {
      planned.push(await supersedeOne({ cwd, rule: id, piece, target, targetArg }));
    }
    const entries = [];
    for (const p of planned) {
      const text = await readText(p.file);
      const next = guard(() => writeBreak(text, { rule: p.rule, piece: p.piece, ...(target !== undefined ? { target } : {}), status: "superseded" }, { sameTarget: (a, b) => sameEntryTarget(a, b, cwd) }));
      await commit({ file: p.file, text, next, kind: "breaks", isTarget: p.isTarget, expected: (now, was) => now.status === "superseded" && ["effect", "check", "piece"].every((k) => now[k] === was?.[k]) });
      entries.push({ path: p.file, rule: p.rule, piece: p.piece, status, notes: [] });
    }
    return { path: entries[0].path, rule: entries[0].rule, rules: entries.map((e) => e.rule), piece: entries[0].piece, status, entries, notes: [] };
  }
  const args = (id) => ({ cwd, rule: id, piece, target, targetArg, effect, check, status });
  const checked = [];
  for (const id of ids) {
    checked.push(await checkBreak(args(id)));
  }
  const entries = [];
  for (const id of ids) {
    entries.push(await breakOne(args(id)));
  }
  const kit = checked[0].kit;
  const listed = new Set(entries.map((e) => norm(e.rule)));
  const notes = entries.flatMap((e) => e.notes);
  for (const e of entries) {
    const measure = kit.rules.find((r) => norm(r.id) === norm(e.rule))?.measure;
    const others = measure === undefined ? [] : kit.rules.filter((r) => r.measure === measure && r.origin !== "norm" && !listed.has(norm(r.id))).map((r) => r.id);
    if (others.length > 0) {
      notes.push(`${others.join(", ")} share the measure of ${e.rule} (${measure}), so the same finding is reported under them; add them to --rule to break them too.`);
    }
  }
  return { path: entries[0].path, rule: entries[0].rule, rules: entries.map((e) => e.rule), piece: entries[0].piece, status, entries, notes };
}

// --rule of a decision: "<id> followed|broken|accepted", or "none" for a decision tied to no rule.
export async function recordDecision({ cwd = process.cwd(), decision, piece, target: targetArg, goal: served, rule, measure }) {
  const target = oneFile(targetArg, cwd);
  const written = String(rule ?? "").trim();
  const none = /^none$/i.test(written);
  const match = /^(\S+)\s+(followed|broken|accepted)$/i.exec(written);
  if (!match && !none) {
    throw new RecordInputError(['--rule needs a rule id and followed, broken or accepted, for example "PA4 followed", or none.']);
  }
  const { file, text, goal, known } = await prepare({ cwd, piece, target, asWritten: targetArg, rule: none ? null : match[1] });
  const action = none ? "none" : match[2].toLowerCase();
  if (action === "accepted" && known.origin === "norm") {
    throw new RecordInputError([`${known.id} is a norm and cannot be accepted. Fix it instead.`]);
  }
  const ruleId = none ? "none" : known.id;
  const given = { decision, piece: goal.piece, ...(target !== undefined ? { target } : {}), goal: served, rule: none ? "none" : `${known.id} ${action}`, measure };
  const next = guard(() => writeDecision(text, given, { sameTarget: (a, b) => sameEntryTarget(a, b, cwd) }));
  const copies = await commit({
    file,
    text,
    next,
    kind: "decisions",
    isTarget: (d) => norm(d.decision) === norm(decision) && norm(d.piece) === norm(goal.piece) && sameEntryTarget(d.target, target, cwd),
    expected: (now) => norm(now.goal) === norm(served) && now.rule === ruleId && now.action === action && norm(now.measure) === norm(measure),
  });
  const notes = copies > 1 ? [`Another entry for decision "${decision}" on ${goal.piece} was left as it was.`] : [];
  return { path: file, decision, piece: goal.piece, notes };
}

const LIBRARY_STATUSES = ["proposed", "approved", "unblocked", "removed"];
const UNBLOCK = '--reason "<your words, date>"';

// Writes or updates the ## Libraries entry with this name. The license (the given one, else the one the entry holds)
// is read with the license policy: approved is refused for a blocked or unknown license (unblocked with the person's
// reason is the way), unblocked is refused for a license that is not blocked, a warned license returns its warning.
// An approved or unblocked library returns the record-decision command that logs the choice.
export async function recordLibrary({ cwd = process.cwd(), name, source, license, use, status, reason }) {
  const state = collapse(status);
  if (!LIBRARY_STATUSES.includes(state)) {
    throw new RecordInputError(["--status must be proposed, approved, unblocked or removed."]);
  }
  if (state === "unblocked" && collapse(reason) === "") {
    throw new RecordInputError([`--status unblocked needs --reason "<the person's words, date>".`]);
  }
  const file = await findFile(cwd);
  const text = await readText(file);
  const isTarget = (l) => norm(l.name) === norm(name);
  const stored = parseLazuliMd(text).libraries.find(isTarget);
  const given = { name, source, license, use, status: state, ...(reason !== undefined ? { reason } : {}) };
  for (const key of Object.keys(given)) {
    if (given[key] === undefined) {
      delete given[key];
    }
  }
  const next = guard(() => writeLibrary(text, given));
  const read = collapse(license ?? stored?.license);
  const { policy } = await loadLicensePolicy(cwd);
  const judged = classifyLicense(read, policy);
  const unknown = isUnknownLicense(read, policy);
  const shown = read === "" ? "An empty license" : read;
  if (state === "approved" && judged.class === "block") {
    throw new RecordInputError([
      unknown
        ? `${shown} is not a license the policy knows; write its SPDX id (for example MIT or Apache-2.0), or record it as unblocked with ${UNBLOCK} if the person allows it.`
        : `${shown} is blocked by the license policy; record it as unblocked with ${UNBLOCK} if the person allows it.`,
    ]);
  }
  if (state === "unblocked" && judged.class !== "block") {
    throw new RecordInputError([`${shown} is not blocked by the license policy; record it as approved.`]);
  }
  const copies = await commit({
    file,
    text,
    next,
    kind: "libraries",
    isTarget,
    expected: (now, was) =>
      ["source", "license", "use", "status", "reason"].every((k) => (given[k] !== undefined ? norm(now[k]) === norm(given[k]) : now[k] === (was === undefined ? "" : was[k]))),
  });
  const entry = parseLazuliMd(await readText(file)).libraries.find(isTarget);
  const notes = copies > 1 ? [`Another entry for library "${entry.name}" was left as it was.`] : [];
  if (state === "proposed" && judged.class === "block") {
    notes.push(
      unknown
        ? `${shown} is not a license the policy knows; write its SPDX id (for example MIT or Apache-2.0).`
        : `${shown} is blocked by the license policy; it can be approved only as unblocked with ${UNBLOCK}.`,
    );
  }
  let decision = null;
  if (state === "approved" || state === "unblocked") {
    // Single quotes are literal in bash and PowerShell; a value holding one gets no printed command.
    const values = [entry.name, read, ...(state === "unblocked" ? [reason] : [])].map(collapse);
    if (values.some((v) => v.includes("'"))) {
      notes.push("The name, license or reason holds a single quote, so no record-decision command is printed; log the choice by hand with record-decision --rule none.");
    } else {
      const why = state === "unblocked" ? `: ${values[2]}` : "";
      // The same words as check-licenses: allowed, warned, blocked, unknown.
      const word = unknown ? "unknown" : { allow: "allowed", warn: "warned", block: "blocked" }[judged.class];
      decision = `lazuli record-decision --decision 'Library ${values[0]} ${state}, license ${values[1]}${why}' --piece '<goal piece>' --goal '<the goal it serves>' --rule none --measure 'the license policy reads ${values[1]} as ${word}'`;
    }
  }
  return { path: file, name: entry.name, status: state, class: judged.class, message: judged.message, decision, notes };
}

// Writes or updates the ## References entry with this name, with the same check as every other log entry:
// everything else in LAZULI.md reads the same after the write. beforeWrite runs once that check passed.
export async function recordReference({ cwd = process.cwd(), name, source, kind, take, avoid, measured, beforeWrite }) {
  const file = await findFile(cwd);
  const text = await readText(file);
  const isTarget = (r) => norm(r.name) === norm(name);
  const given = { name, source, kind, measured, ...(take !== undefined ? { take } : {}), ...(avoid !== undefined ? { avoid } : {}) };
  const next = guard(() => writeReference(text, given));
  const copies = await commit({
    file,
    text,
    next,
    kind: "references",
    isTarget,
    expected: (now, was) =>
      ["source", "kind", "measured"].every((k) => norm(now[k]) === norm(given[k])) &&
      ["take", "avoid"].every((k) => isDeepStrictEqual(now[k], given[k] !== undefined ? given[k] : was === undefined ? [] : was[k])),
    beforeWrite,
  });
  const entry = parseLazuliMd(await readText(file)).references.find(isTarget);
  const notes = copies > 1 ? [`Another entry for reference "${entry.name}" was left as it was.`] : [];
  return { path: file, entry, notes };
}

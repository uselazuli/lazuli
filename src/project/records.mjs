import fs from "node:fs/promises";
import path from "node:path";
import { readLazuliMd } from "./lazuli-md.mjs";
import { matchGoals, targetKey } from "./match.mjs";
import { findTask, noTaskMessage } from "./tasks.mjs";

export class RecordError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "RecordError";
    this.code = "RECORD_INVALID";
    this.problems = problems;
  }
}

const norm = (s) => String(s ?? "").trim().toLowerCase();
const isText = (v) => typeof v === "string" && v.trim() !== "";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
// Implementation tolerances, not rules: the longest text a record stores, and how long a write waits for another.
export const MAX_TEXT_CHARS = 2000;
const LOCK_TRIES = 100;
const LOCK_WAIT_MS = 50;
const LOCK_STALE_MS = 30000;
const CAPTURE_ID = /^[0-9A-Za-z_-]+$/;

const VERDICTS = ["redo", "fix", "approve"];
const IDEAS = ["shown", "missing", "none"];
const DIMENSIONS = ["understand", "feel", "do"];
const LEVELS = ["met", "partly", "missed"];

function validateFirstLook(data, { manifest, records }) {
  const problems = [];
  // A pending review holds no first look, so it does not lock the capture: the real review replaces it.
  if (records.some((r) => r.kind === "review" && r.captureId === manifest.captureId && r.data?.verdict !== "pending")) {
    problems.push(`A review is already recorded for ${manifest.captureId}; its first look cannot be replaced.`);
  }
  if (!isText(data.reader)) {
    problems.push("reader is required.");
  }
  if (!Array.isArray(data.answers)) {
    problems.push("answers must be a list with one answer per captured width.");
    return problems;
  }
  const answers = data.answers.filter(isObject);
  for (const a of answers) {
    if (!Number.isInteger(a.width)) {
      problems.push(`Width ${JSON.stringify(a.width)} must be a whole number of pixels.`);
    }
  }
  if (answers.length !== data.answers.length) {
    problems.push("Each answer must be an object.");
  }
  for (const w of manifest.widths) {
    const n = answers.filter((a) => a.width === w).length;
    if (n === 0) {
      problems.push(`No answer for width ${w}.`);
    } else if (n > 1) {
      problems.push(`More than one answer for width ${w}.`);
    }
  }
  for (const a of answers) {
    if (!Number.isInteger(a.width)) {
      continue;
    }
    if (!manifest.widths.includes(a.width)) {
      problems.push(`Width ${a.width} was not captured.`);
      continue;
    }
    for (const field of ["about", "mainAction", "feeling"]) {
      if (!isText(a[field])) {
        problems.push(`Answer for width ${a.width}: ${field} is required.`);
      }
    }
  }
  return problems;
}

// A review nobody could run: it records why, needs no first look, goals or fixes, and never opens the gate.
function validatePendingReview(data) {
  const problems = [];
  if (!isText(data.reason)) {
    problems.push("A pending review needs a reason: say who or what was missing.");
  }
  const given = (v) => v !== undefined && !(Array.isArray(v) && v.length === 0);
  if (given(data.goals)) {
    problems.push("A pending review judges no goals; leave goals out.");
  }
  if (given(data.fixes)) {
    problems.push("A pending review lists no fixes; leave fixes out.");
  }
  return problems;
}

function validateReview(data, { manifest, goals, records, idea }) {
  if (data.verdict === "pending") {
    return validatePendingReview(data);
  }
  const problems = [];
  if (!records.some((r) => r.kind === "first-look" && r.captureId === manifest.captureId)) {
    problems.push(`Record the first look for ${manifest.captureId} before the review.`);
  }
  if (!isText(data.reviewer)) {
    problems.push("reviewer is required.");
  }
  if (!VERDICTS.includes(data.verdict)) {
    problems.push(`verdict must be one of ${VERDICTS.join(", ")}, or pending with a reason when no reviewer is available.`);
  }
  if (!IDEAS.includes(data.idea)) {
    problems.push(`idea must be one of ${IDEAS.join(", ")}.`);
  } else if (data.idea === "none" && idea) {
    problems.push("idea is none, but LAZULI.md has an idea; use shown or missing.");
  }

  const judged = Array.isArray(data.goals) ? data.goals.filter(isObject) : [];
  if (!Array.isArray(data.goals)) {
    problems.push("goals must be a list with one item per goal of the page.");
  }
  const named = new Map();
  for (const g of judged) {
    const piece = norm(g.piece);
    named.set(piece, (named.get(piece) ?? 0) + 1);
  }
  for (const g of goals) {
    const n = named.get(norm(g.piece)) ?? 0;
    if (n === 0 && Array.isArray(data.goals)) {
      problems.push(`Goal "${g.piece}" is not judged.`);
    } else if (n > 1) {
      problems.push(`Goal "${g.piece}" is judged more than once.`);
    }
  }
  const known = new Set(goals.map((g) => norm(g.piece)));
  for (const g of judged) {
    if (!known.has(norm(g.piece))) {
      problems.push(`"${g.piece}" is not a goal of this page.`);
    }
  }
  for (const g of judged) {
    const label = g.piece;
    for (const d of DIMENSIONS) {
      if (!LEVELS.includes(g[d])) {
        problems.push(`Goal "${label}": ${d} must be one of ${LEVELS.join(", ")}.`);
      } else if (g[d] === "missed" && data.verdict === "approve") {
        problems.push(`approve with a missed goal: "${label}" ${d}.`);
      }
    }
    if (!isText(g.evidence)) {
      problems.push(`Goal "${label}": evidence is required.`);
    }
  }

  const fixesOk = Array.isArray(data.fixes) && data.fixes.every(isText);
  if (!fixesOk) {
    problems.push("fixes must be a list of text, one change per item.");
  } else if ((data.verdict === "fix" || data.verdict === "redo") && data.fixes.length === 0) {
    problems.push(`${data.verdict} needs at least one fix.`);
  }
  return problems;
}

// One entry per kind. Later sub-plans add kinds (F adds "task") by adding an entry here.
// normalize keeps only the known fields of a valid record, so nothing else is stored.
function normalizeFirstLook(d) {
  return { captureId: d.captureId, reader: d.reader, answers: d.answers.map((a) => ({ width: a.width, about: a.about, mainAction: a.mainAction, feeling: a.feeling })) };
}

// ctx carries the goals of the page and the idea as LAZULI.md has them now; the review keeps that text so the gate can tell when it changed.
function normalizeReview(d, ctx) {
  if (d.verdict === "pending") {
    return { captureId: d.captureId, verdict: "pending", reason: d.reason };
  }
  const textOf = (piece) => {
    const g = ctx.goals.find((x) => norm(x.piece) === norm(piece));
    return { understand: g?.understand ?? "", feel: g?.feel ?? "", do: g?.do ?? "" };
  };
  return {
    captureId: d.captureId,
    reviewer: d.reviewer,
    verdict: d.verdict,
    idea: d.idea,
    ideaText: ctx.idea ?? "",
    goals: d.goals.map((g) => ({ piece: g.piece, understand: g.understand, feel: g.feel, do: g.do, evidence: g.evidence, goalText: textOf(g.piece) })),
    fixes: [...d.fixes],
  };
}

// A closed simulated task. record-task builds the data from the step maps and the answers, so only the
// one-record-per-task rule is checked here. It never counts as a review: the gate reads reviews only.
const TASK_OUTCOMES = ["done", "stuck", "stopped", "left"];

function validateTask(data, { manifest, records }) {
  const problems = [];
  if (records.some((r) => r.kind === "task" && r.taskId === manifest.taskId)) {
    problems.push(`A task record for ${manifest.taskId} is already stored.`);
  }
  if (!TASK_OUTCOMES.includes(data.outcome)) {
    problems.push(`outcome must be one of ${TASK_OUTCOMES.join(", ")}.`);
  }
  return problems;
}

function normalizeTask(d) {
  return { taskId: d.taskId, piece: d.piece, task: d.task, tester: d.tester, outcome: d.outcome, reason: d.reason ?? null, remembered: d.remembered ?? "", steps: Array.isArray(d.steps) ? d.steps : [], counts: d.counts };
}

// locate: the field of the data that names the folder the record belongs to, how to find it, and what to
// say when it is missing. Kinds without one belong to a capture.
const CAPTURE_LOCATOR = {
  id: "captureId",
  find: findCapture,
  missing: (id) => (isText(id) ? `No capture "${id}" under .lazuli/captures. Run capture first.` : "captureId is required."),
};

export const RECORD_KINDS = {
  "first-look": { validate: validateFirstLook, normalize: normalizeFirstLook },
  review: { validate: validateReview, normalize: normalizeReview },
  task: { validate: validateTask, normalize: normalizeTask, locate: { id: "taskId", find: findTask, missing: (id) => (isText(id) ? noTaskMessage(id) : "taskId is required.") } },
};

function longTexts(value, found = []) {
  if (typeof value === "string") {
    if (value.length > MAX_TEXT_CHARS) {
      found.push(value);
    }
  } else if (Array.isArray(value)) {
    value.forEach((v) => longTexts(v, found));
  } else if (isObject(value)) {
    Object.values(value).forEach((v) => longTexts(v, found));
  }
  return found;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Writes next to the file and renames over it, so a failed write never leaves a half file.
export async function writeFileAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    await fs.writeFile(tmp, text);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
  try {
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    if (err?.code !== "EPERM" && err?.code !== "EBUSY") {
      throw err;
    }
    await fs.writeFile(file, text);
  }
}

// One writer at a time per records file: a lock file made with the wx flag, removed in finally.
export async function withLock(file, fn) {
  const lock = `${file}.lock`;
  let held = false;
  for (let i = 0; i < LOCK_TRIES && !held; i++) {
    try {
      await (await fs.open(lock, "wx")).close();
      held = true;
    } catch (err) {
      if (err?.code !== "EEXIST" && err?.code !== "EPERM" && err?.code !== "EBUSY") {
        throw err;
      }
      try {
        if (Date.now() - (await fs.stat(lock)).mtimeMs > LOCK_STALE_MS) {
          await fs.rm(lock, { force: true });
          continue;
        }
      } catch {
        continue;
      }
      await sleep(LOCK_WAIT_MS);
    }
  }
  if (!held) {
    throw new RecordError([`Another run holds ${lock}; try again.`]);
  }
  try {
    return await fn();
  } finally {
    await fs.rm(lock, { force: true });
  }
}

export function recordFilePath(cwd, key) {
  return path.join(path.resolve(cwd), ".lazuli", "records", `${key}.json`);
}

// Finds .lazuli/captures/*/<captureId>/capture.json. The manifest comes back with absolute dir and targetFile, and folderKey, the folder it was found in.
export async function findCapture(cwd, captureId) {
  if (typeof captureId !== "string" || !CAPTURE_ID.test(captureId)) {
    return null;
  }
  const root = path.resolve(cwd);
  const base = path.join(root, ".lazuli", "captures");
  let keys;
  try {
    keys = await fs.readdir(base);
  } catch {
    return null;
  }
  for (const key of keys) {
    try {
      const manifest = JSON.parse(await fs.readFile(path.join(base, key, captureId, "capture.json"), "utf8"));
      const abs = (p) => (typeof p === "string" && !path.isAbsolute(p) ? path.resolve(root, p) : p);
      return { ...manifest, folderKey: key, dir: abs(manifest.dir) ?? path.join(base, key, captureId), targetFile: abs(manifest.targetFile) };
    } catch {
      // not in this folder, or unreadable: keep looking
    }
  }
  return null;
}

async function readFileRecords(file) {
  let text;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") {
      return null;
    }
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  if (!isObject(parsed) || !Array.isArray(parsed.records)) {
    throw new RecordError([`${file} is not a records file; it was left as it was.`]);
  }
  return parsed;
}

// Records of a page, oldest first, [] when there are none. Every written form of the target gives the same file.
// Records kept under the key of the path as written (Lazuli 1.0, or a capture taken before links were resolved)
// are read too, so a project reached through a link loses none.
export async function readRecords(cwd, target) {
  const root = path.resolve(cwd);
  const keys = [...new Set([targetKey(target, root), targetKey(target, root, false)])];
  const records = [];
  for (const key of keys) records.push(...((await readFileRecords(recordFilePath(root, key)))?.records ?? []));
  return keys.length === 1 ? records : records.sort((x, y) => String(x.at).localeCompare(String(y.at)));
}

export async function appendRecord({ cwd = process.cwd(), kind, data, beforeWrite }) {
  const root = path.resolve(cwd);
  const entry = Object.hasOwn(RECORD_KINDS, kind) ? RECORD_KINDS[kind] : null;
  if (!entry) {
    throw new RecordError([`Unknown record kind "${kind}".`]);
  }
  if (!isObject(data)) {
    throw new RecordError(["The record must be a JSON object."]);
  }
  const locate = entry.locate ?? CAPTURE_LOCATOR;
  const manifest = await locate.find(root, data[locate.id]);
  if (!manifest) {
    throw new RecordError([locate.missing(data[locate.id])]);
  }
  const file = recordFilePath(root, manifest.folderKey);
  await fs.mkdir(path.dirname(file), { recursive: true });
  return withLock(file, async () => {
    const existing = await readFileRecords(file);
    const records = existing?.records ?? [];
    const md = await readLazuliMd(root);
    const goals = matchGoals(md, manifest.target, root);
    const problems = entry.validate(data, { manifest, goals, records, idea: md?.idea ?? null });
    if (problems.length > 0) {
      throw new RecordError(problems);
    }
    const clean = entry.normalize(data, { goals, idea: md?.idea ?? null });
    if (longTexts(clean).length > 0) {
      throw new RecordError([`A text is longer than ${MAX_TEXT_CHARS} characters.`]);
    }
    const record = { kind, at: new Date().toISOString(), [locate.id]: manifest[locate.id], data: clean };
    if (beforeWrite) {
      await beforeWrite(record, manifest);
    }
    await writeFileAtomic(file, JSON.stringify({ target: existing?.target ?? manifest.target, records: [...records, record] }, null, 2));
    return record;
  });
}

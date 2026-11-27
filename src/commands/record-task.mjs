import fs from "node:fs/promises";
import path from "node:path";
import { MAX_TEXT_CHARS, RecordError, appendRecord, recordFilePath, withLock, writeFileAtomic } from "../project/records.mjs";
import { LEAVES, STOP_CHECKOUT, STOP_CONTROL, STOP_PAGE, findTask, flowStopUrl, isLocalTarget, noTaskMessage } from "../project/tasks.mjs";
import { readAnswerFile } from "./record-answers.mjs";

// One answer of the tester per step of a simulated task. Everything is checked before anything is written;
// a task that ends gets one task record, made of counts from the step maps and the answers, never a score.

const OUTCOMES = ["continue", "done", "stuck"];
const isText = (v) => typeof v === "string" && v.trim() !== "";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const readJson = async (file) => JSON.parse(await fs.readFile(file, "utf8"));
const mapFile = (dir, n) => path.join(dir, `step-${n}.json`);
// Text the page controls (a link's address, an element's name, a reason naming an origin) is clipped to the
// longest text a record keeps, marked as clipped, so the page can never make the record refuse the close.
export const CLIPPED = " [clipped]";
export const clip = (text) => (typeof text === "string" && text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS - CLIPPED.length)}${CLIPPED}` : text);

// The reason a stop page gives: the one map-page wrote on its actions or in its note.
function pageReason(map) {
  const fromAction = map.actions?.find((a) => isText(a?.reason))?.reason;
  if (fromAction) return fromAction;
  for (const n of map.notes ?? []) {
    const m = /^Every action is stop: (.+)\.$/.exec(String(n));
    if (m) return m[1];
  }
  return STOP_PAGE;
}

// The answer's problems, each naming the step. On a stop page the tester's choice changes nothing, so
// only taskId and step are required there; any other field given is still checked.
function checkAnswer(data, map, n) {
  const problems = [];
  const say = (text) => problems.push(`Step ${n}: ${text}`);
  const relaxed = map.stopPage === true;
  const ids = new Set((map.actions ?? []).map((a) => a.id));
  const has = (k) => data[k] !== undefined;
  for (const k of ["tester", "why"]) {
    if ((!relaxed || has(k)) && !isText(data[k])) say(`${k} is required.`);
  }
  const outcomeOk = OUTCOMES.includes(data.outcome);
  if ((!relaxed || has("outcome")) && !outcomeOk) say(`outcome must be one of ${OUTCOMES.join(", ")}.`);
  if (typeof data.chose === "string") {
    if (!ids.has(data.chose)) say(`chose ${JSON.stringify(data.chose)} is not in the map of step ${n}.`);
  } else if (data.chose === null || (relaxed && !has("chose"))) {
    if (!relaxed && outcomeOk && data.outcome === "continue") say("chose is null, which only a done or stuck outcome allows.");
  } else {
    say(`chose must be an id of the map of step ${n}, or null.`);
  }
  if (!relaxed || has("considered")) {
    if (!Array.isArray(data.considered) || !data.considered.every((c) => typeof c === "string")) {
      say(`considered must be a list of ids of the map of step ${n}.`);
    } else {
      for (const c of data.considered.filter((x) => !ids.has(x))) say(`considered ${JSON.stringify(c)} is not in the map of step ${n}.`);
    }
  }
  if ((!relaxed || has("hesitated")) && typeof data.hesitated !== "boolean") {
    say("hesitated must be true or false.");
  } else if (data.hesitated === true && !isText(data.hesitation)) {
    say("hesitation is required when hesitated is true.");
  }
  if (has("hesitation") && typeof data.hesitation !== "string") say("hesitation must be text.");
  if (data.outcome === "done" || data.outcome === "stuck") {
    if (!isText(data.remembered)) say(`remembered is required when the outcome is ${data.outcome}.`);
  } else if (has("remembered") && typeof data.remembered !== "string") {
    say("remembered must be text.");
  }
  return problems;
}

// The fields task.json keeps of an answer, and nothing else.
function cleanAnswer(data, taskId, n) {
  const text = (v) => (typeof v === "string" ? v : "");
  return {
    taskId,
    step: n,
    tester: text(data.tester),
    chose: typeof data.chose === "string" ? data.chose : null,
    considered: Array.isArray(data.considered) ? [...data.considered] : [],
    hesitated: data.hesitated === true,
    hesitation: text(data.hesitation),
    why: text(data.why),
    outcome: OUTCOMES.includes(data.outcome) ? data.outcome : null,
    remembered: text(data.remembered),
  };
}

// How the step ends. A stop page closes as stopped whatever was chosen; the tester's done or stuck
// closes as itself; a continue goes where the chosen action allows.
function decide(map, answer, taskId) {
  if (map.stopPage === true) {
    return { closed: { outcome: "stopped", reason: pageReason(map) }, next: null };
  }
  if (answer.outcome === "done" || answer.outcome === "stuck") {
    return { closed: { outcome: answer.outcome, reason: null }, next: null };
  }
  const action = map.actions.find((a) => a.id === answer.chose);
  if (action.act === "follow") {
    // map-page never marks such a link follow; checked again here so a walk never opens one.
    if (typeof action.href === "string" && !isLocalTarget(action.href) && flowStopUrl(action.href)) {
      return { closed: { outcome: "stopped", reason: STOP_CHECKOUT }, next: null };
    }
    // The next step takes its address from the map, so no page text goes into the printed line.
    return { closed: null, next: `map-page --task ${taskId}` };
  }
  if (action.act === "act") {
    // map-page marks a control act only on a local page; checked again so the act line never names one elsewhere.
    if (map.local !== true) {
      return { closed: { outcome: "stopped", reason: STOP_CONTROL }, next: null };
    }
    const name = oneLine(action.name);
    const label = name === "" ? action.id : `${JSON.stringify(name)} (${action.id})`;
    return { closed: null, next: `${label} is a ${action.kind} on a local page: act on it in your own browser on the local app, or open the screen it leads to by its own URL, then run map-page <url> --task ${taskId}.` };
  }
  if (action.act === "leave") {
    return { closed: { outcome: "left", reason: action.reason ?? LEAVES }, next: null };
  }
  return { closed: { outcome: "stopped", reason: action.reason ?? null }, next: null };
}

// The task record: one entry per mapped step, counted from that step's map and its answer. The tester is
// the latest answer that names one (a stop page may close on a bare answer, or with none when map-page
// closes it); remembered is the last step's. piece and task come from LAZULI.md and are clipped like page text.
function taskData(m, maps, answers, closed) {
  const tester = [...answers].reverse().find((a) => isText(a?.tester))?.tester ?? "";
  const last = answers.find((a) => a?.step === m.steps.at(-1)?.n);
  const steps = m.steps.map((s, i) => {
    const map = maps[i];
    const a = answers.find((x) => x?.step === s.n) ?? cleanAnswer({}, m.taskId, s.n);
    const action = typeof a.chose === "string" ? map.actions.find((x) => x.id === a.chose) : null;
    return {
      step: s.n,
      target: clip(s.target),
      offered: map.offered?.firstView ?? 0,
      total: map.offered?.total ?? 0,
      chose: a.chose,
      chosenName: action ? clip(oneLine(action.name)) : null,
      scrolled: action ? action.firstView !== true : false,
      considered: a.considered,
      hesitated: a.hesitated,
      hesitation: a.hesitation,
      why: a.why,
    };
  });
  const counts = { steps: steps.length, hesitations: steps.filter((s) => s.hesitated).length, scrolls: steps.filter((s) => s.scrolled).length };
  return { taskId: m.taskId, piece: clip(m.piece), task: clip(m.task), tester, outcome: closed.outcome, reason: closed.reason === null ? null : clip(closed.reason), remembered: last?.remembered ?? "", steps, counts };
}

export function taskSummary(data) {
  const hes = data.steps.filter((s) => s.hesitated);
  const said = hes.length === 0 ? plural(0, "hesitation") : `${plural(hes.length, "hesitation")} (${hes.map((s) => `step ${s.step}: "${oneLine(s.hesitation)}"`).join("; ")})`;
  const remembered = isText(data.remembered) ? `"${oneLine(data.remembered)}"` : "nothing";
  return `Task "${oneLine(data.task)}" ${data.outcome} after ${plural(data.counts.steps, "step")}; ${said}; choices in the first view per step: ${data.steps.map((s) => s.offered).join(", ")}; remembered: ${remembered}.`;
}

// This task's stored record, when the records file already holds one (a run that stopped between the
// record and task.json). An unreadable file is left to appendRecord, which refuses it.
async function storedRecord(file, taskId) {
  try {
    const parsed = await readJson(file);
    return (Array.isArray(parsed?.records) && parsed.records.find((r) => r?.kind === "task" && r.taskId === taskId)) || null;
  } catch {
    return null;
  }
}

// Closes a task: the one task record first, then task.json with its answers and the outcome. record-task
// and map-page (a next screen that cannot be mapped or opened) both close through here, under the task's
// lock, with m read again under it. A record already stored wins: the summary and task.json follow it.
export async function closeTask({ root, m, answers, closed }) {
  const maps = [];
  for (const st of m.steps) maps.push(await readJson(mapFile(m.dir, st.n)));
  const recordsFile = recordFilePath(root, m.folderKey);
  const stored = await storedRecord(recordsFile, m.taskId);
  let data = stored?.data;
  if (!data) {
    data = taskData(m, maps, answers, closed);
    await appendRecord({ cwd: root, kind: "task", data });
  }
  const final = { outcome: data.outcome, reason: data.reason ?? null };
  const taskFile = path.join(m.dir, "task.json");
  const raw = await readJson(taskFile);
  await writeFileAtomic(taskFile, `${JSON.stringify({ ...raw, answers, closed: { ...final, at: new Date().toISOString() } }, null, 2)}\n`);
  return { closed: final, summary: taskSummary(data), path: recordsFile };
}

export async function recordTaskStep({ cwd = process.cwd(), file }) {
  const root = path.resolve(cwd);
  const data = await readAnswerFile(root, file);
  if (!isObject(data)) {
    throw new RecordError(["The answer must be a JSON object."]);
  }
  if (!isText(data.taskId)) {
    throw new RecordError(["taskId is required."]);
  }
  const found = await findTask(root, data.taskId);
  if (!found) {
    throw new RecordError([noTaskMessage(data.taskId)]);
  }
  const taskFile = path.join(found.dir, "task.json");
  // The same lock map-page takes, so a step is never mapped and answered at once.
  return withLock(taskFile, async () => {
    const m = await findTask(root, data.taskId);
    if (!m) {
      throw new RecordError([noTaskMessage(data.taskId)]);
    }
    const n = m.steps.length;
    const answers = Array.isArray(m.answers) ? m.answers : [];
    const s = data.step;
    if (!Number.isInteger(s)) {
      throw new RecordError([`step must be the number of the step answered; the last mapped step of task ${m.taskId} is ${n}.`]);
    }
    if (m.closed) {
      throw new RecordError([`Task ${m.taskId} is closed (${m.closed.outcome}) after step ${n}; step ${s} takes no answer.`]);
    }
    if (s < 1 || s > n) {
      throw new RecordError([`Step ${s} of task ${m.taskId} was never mapped; the last mapped step is ${n}.`]);
    }
    if (answers.some((a) => a?.step === s)) {
      throw new RecordError([`Step ${s} of task ${m.taskId} already has an answer.`]);
    }
    if (s !== n) {
      throw new RecordError([`Step ${s} of task ${m.taskId} is not the last mapped step (${n}).`]);
    }
    const map = await readJson(mapFile(m.dir, n));
    const problems = checkAnswer(data, map, n);
    const answer = cleanAnswer(data, m.taskId, n);
    const texts = [answer.tester, answer.chose, ...answer.considered, answer.hesitation, answer.why, answer.remembered];
    if (texts.some((t) => typeof t === "string" && t.length > MAX_TEXT_CHARS)) {
      problems.push(`Step ${n}: a text is longer than ${MAX_TEXT_CHARS} characters.`);
    }
    if (problems.length > 0) {
      throw new RecordError(problems);
    }

    const { closed, next } = decide(map, answer, m.taskId);
    const raw = await readJson(taskFile);
    const allAnswers = [...answers, answer];
    if (!closed) {
      await writeFileAtomic(taskFile, `${JSON.stringify({ ...raw, answers: allAnswers }, null, 2)}\n`);
      return { taskId: m.taskId, step: n, closed: null, next, summary: null, path: null };
    }
    // The record first: a failed append leaves task.json as it was, so the same answer can be sent again.
    const done = await closeTask({ root, m, answers: allAnswers, closed });
    return { taskId: m.taskId, step: n, next: null, ...done };
  });
}

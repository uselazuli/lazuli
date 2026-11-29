import path from "node:path";
import { toUrl } from "../browser.mjs";
import { isStale, readEdits } from "./edits.mjs";
import { isOptionsGoal } from "./lazuli-md.mjs";
import { matchGoals, targetKey } from "./match.mjs";
import { findCapture, readRecords } from "./records.mjs";

export { isStale };

const norm = (s) => String(s ?? "").trim().toLowerCase();

const isUrlTarget = (target, cwd) => !toUrl(target, cwd).startsWith("file:");

const LEVELS = ["met", "partly", "missed"];

// null when a dimension is absent or not one of the three levels: such a record is never read as met.
function levelOf(judged) {
  const levels = [judged.understand, judged.feel, judged.do];
  if (!levels.every((l) => LEVELS.includes(l))) {
    return null;
  }
  if (levels.includes("missed")) {
    return "missed";
  }
  return levels.includes("partly") ? "partly" : "met";
}

// What the review saw of the goal and the idea must still be what LAZULI.md says. A record without that text is never fresh.
function textChanged(data, judged, goal, md) {
  const same = (a, b) => String(a ?? "").trim() === String(b ?? "").trim();
  const t = judged.goalText;
  if (!t || !["understand", "feel", "do"].every((k) => same(t[k], goal[k]))) {
    return `Goal ${goal.piece} changed after it was reviewed.`;
  }
  if (typeof data.ideaText !== "string" || !same(data.ideaText, md?.idea)) {
    return "The idea changed after the review.";
  }
  return null;
}

// The latest review of a page and the capture it was made on. Read once per page.
async function reviewOf(cwd, target) {
  const records = await readRecords(cwd, target);
  const review = [...records].reverse().find((r) => r.kind === "review") ?? null;
  const manifest = review ? await findCapture(cwd, review.captureId) : null;
  return { review, manifest };
}

// What the recorded checks say about the goals. It never measures or judges: it only reads records and edit times.
export async function gateStatus({ cwd = process.cwd(), md, target }) {
  const root = path.resolve(cwd);
  const mode = md?.mode ?? "director";
  const wanted = target ? matchGoals(md, target, root) : (md?.goals ?? []);
  const edits = await readEdits(root);
  const pages = new Map();
  const goals = [];
  const items = [];
  const notes = [];
  let urlChecked = false;
  let fileChecked = false;
  let anyReview = false;

  for (const g of wanted) {
    if (!g.target) {
      goals.push({ piece: g.piece, target: null, status: "no-target", verdict: null, reviewedAt: null, reviewer: null });
      notes.push(`"${g.piece}" has no Target, so Lazuli cannot check it; check it by hand.`);
      continue;
    }
    // An options goal covers option files; an option review never counts for the page.
    if (isOptionsGoal(g)) {
      goals.push({ piece: g.piece, target: g.target, status: "options", verdict: null, reviewedAt: null, reviewer: null });
      notes.push(`"${g.piece}" covers option files (${g.target}); options are not gated. Give the chosen page its own goal.`);
      continue;
    }
    const key = targetKey(g.target, root);
    if (!pages.has(key)) {
      pages.set(key, await reviewOf(root, g.target));
    }
    const { review, manifest } = pages.get(key);
    const base = { piece: g.piece, target: g.target, verdict: review?.data?.verdict ?? null, reviewedAt: review?.at ?? null, reviewer: review?.data?.reviewer ?? null };
    if (!review) {
      goals.push({ ...base, status: "not-checked" });
      items.push(`${g.piece}: no recorded check. Run capture, the first look and review-design.`);
      continue;
    }
    anyReview = true;
    if (isUrlTarget(g.target, root)) {
      urlChecked = true;
    } else {
      fileChecked = true;
    }
    if (review.data?.verdict === "pending") {
      const reason = review.data.reason ?? "no reason recorded";
      goals.push({ ...base, status: "pending", reason });
      items.push(`${g.piece}: review pending (${reason}). Run the first look and the review, then record them, before delivery.`);
      continue;
    }
    if (!manifest) {
      goals.push({ ...base, status: "stale" });
      items.push(`${g.piece}: the capture of the last review is missing. Capture and review again.`);
      continue;
    }
    const page = pages.get(key);
    // Computed once per page: it stats the page file and every file it links.
    page.stale ??= isStale(manifest, edits, root);
    if (page.stale) {
      goals.push({ ...base, status: "stale" });
      items.push(`${g.piece}: the review is older than the last edit. Capture and review again.`);
      continue;
    }
    const judged = (review.data?.goals ?? []).find((j) => norm(j.piece) === norm(g.piece));
    if (!judged) {
      goals.push({ ...base, status: "not-checked" });
      items.push(`${g.piece}: the last review did not judge this goal. Capture and review again.`);
      continue;
    }
    const status = levelOf(judged);
    if (status === null) {
      goals.push({ ...base, status: "not-checked" });
      items.push(`${g.piece}: the recorded review has a missing or unknown level for this goal. Capture and review again.`);
      continue;
    }
    const changed = textChanged(review.data, judged, g, md);
    if (changed) {
      goals.push({ ...base, status: "stale" });
      if (!items.includes(changed)) {
        items.push(changed);
      }
      continue;
    }
    goals.push({ ...base, status });
    if (status !== "met") {
      items.push(`${g.piece}: the reviewer judged this goal ${status === "partly" ? "partly met" : "missed"}. Make the fixes it lists, then capture and review again.`);
    } else if (base.verdict !== "approve") {
      items.push(`${g.piece}: the goals are met but the review verdict is ${base.verdict}. Make the fixes it lists, then capture and review again.`);
    }
  }

  const isGated = (g) => g.target && g.status !== "options";
  const gated = new Set(goals.filter(isGated).map((g) => norm(g.piece)));
  const tryingBreaks = [];
  for (const b of md?.breaks ?? []) {
    if (b.status === "trying" && gated.has(norm(b.piece)) && !tryingBreaks.some((t) => norm(t.rule) === norm(b.rule) && norm(t.piece) === norm(b.piece))) {
      tryingBreaks.push({ rule: b.rule, piece: b.piece });
      items.push(`Break ${b.rule} on ${b.piece} is still trying. Keep it or revert it.`);
    }
  }
  if (urlChecked) {
    notes.push("A URL target is checked for freshness only from edits the hook recorded; a change made outside the agent is not seen.");
  }
  const gatedGoals = goals.filter(isGated);
  // With only options goals, their note already says why nothing is gated.
  if (gatedGoals.length === 0 && !goals.some((g) => g.status === "options")) {
    if (target && (md?.goals ?? []).length > 0) {
      items.push(`No goal in LAZULI.md has this Target: ${target}`);
    } else {
      notes.push("No goal has a Target, so nothing can be gated.");
    }
  }
  if (edits.corrupt && anyReview) {
    notes.push(".lazuli/edits.json could not be read, so every review counts as stale until it is fixed or removed.");
  }
  if (fileChecked) {
    notes.push("For a file target, freshness covers the page file, the local stylesheets, scripts and images it references directly, and the edits the hook recorded. It does not follow @import, srcset or files those load.");
  }
  const passed = gatedGoals.length > 0 && gatedGoals.every((g) => g.status === "met" && g.verdict === "approve") && tryingBreaks.length === 0;
  return { mode, passed, goals, tryingBreaks, items, notes };
}

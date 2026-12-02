import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { toUrl } from "../browser.mjs";
import { isOptionsGoal } from "./lazuli-md.mjs";

// The real path of a file, links (symlinks, Windows junctions, macOS /var -> /private/var) resolved. A file not
// written yet keeps its own name under the real path of the nearest folder that exists.
function realFile(file) {
  try {
    return realpathSync.native(file);
  } catch {
    const parent = path.dirname(file);
    return parent === file ? file : path.join(realFile(parent), path.basename(file));
  }
}

// A file URL through the real path of its file, so a project reached through a link and through its real path
// gives one identity; the URL as it was when nothing changes or it does not name a local path.
function realFileUrl(url) {
  try {
    const file = fileURLToPath(url);
    const real = realFile(file);
    return real === file ? url : pathToFileURL(real).href;
  } catch {
    return url;
  }
}

// A page identity string: file URLs decoded (through the real path), web URLs by origin + path (no trailing
// slash) + query. real false: the file URL as written (the identity of Lazuli 1.0, kept to find older records).
export function identity(target, cwd, real = true) {
  const url = toUrl(target, cwd);
  if (/^file:/i.test(url)) {
    const file = real ? realFileUrl(url) : url;
    let decoded = file;
    try {
      decoded = decodeURIComponent(file);
    } catch {
      // keep the raw URL when it holds a stray percent sign
    }
    return process.platform === "win32" ? decoded.toLowerCase() : decoded;
  }
  try {
    const u = new URL(url);
    return `${u.origin.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return url;
  }
}

export function sameTarget(a, b, cwd) {
  if (typeof a !== "string" || typeof b !== "string" || a.trim() === "" || b.trim() === "") {
    return false;
  }
  return identity(a.trim(), cwd) === identity(b.trim(), cwd);
}

const KEY_BASE_MAX = 40;

// A folder-safe key for a page: its last path segment (the host for a URL root) plus a short hash of its
// identity. Every written form that sameTarget treats as equal gives the same key. real false: the key from the
// path as written, the key Lazuli 1.0 gave (records written under it are still read, see readRecords).
export function targetKey(target, cwd, real = true) {
  const text = String(target).trim();
  const hash = createHash("sha1").update(identity(text, cwd, real)).digest("hex").slice(0, 10);
  let base = "";
  try {
    const u = new URL(toUrl(text, cwd));
    const last = u.pathname.split("/").filter((p) => p !== "").pop();
    base = last ?? (u.protocol === "file:" ? "" : u.hostname);
    try {
      base = decodeURIComponent(base);
    } catch {
      // keep the raw segment when it holds a stray percent sign
    }
  } catch {
    // an unparseable target keeps the generic base
  }
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, KEY_BASE_MAX).replace(/-+$/, "");
  return `${slug || "page"}-${hash}`;
}

// A path relative to cwd with forward slashes and no leading ./, or null for a URL target.
export function relativeFile(target, cwd) {
  const url = toUrl(String(target).trim(), cwd);
  if (!/^file:/i.test(url)) {
    return null;
  }
  let file;
  try {
    file = fileURLToPath(url);
  } catch {
    return null;
  }
  // The file as written, against the cwd as given or, when that leaves the project, against the cwd's real path
  // (a project reached through a link). The file's own links are followed only in the last try, so a linked
  // sub-folder that the earlier tries place inside stays there.
  const inside = (rel) => rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
  const given = path.resolve(cwd);
  let rel = path.relative(given, file);
  // Then both sides through their real paths (a target written through a link to the project, the cwd at its real
  // path), only when that lands inside the project.
  const realCwd = realFile(given);
  for (const other of [() => path.relative(realCwd, file), () => path.relative(realCwd, realFile(file))]) {
    if (inside(rel)) break;
    const next = other();
    if (inside(next)) rel = next;
  }
  return rel.split(path.sep).join("/");
}

// The Target glob of an options goal against a local file: * matches any run of characters except /.
function globMatches(glob, target, cwd) {
  const rel = relativeFile(target, cwd);
  if (rel === null) {
    return false;
  }
  const pattern = path.posix.normalize(glob.trim().replace(/\\/g, "/")).replace(/^\.\//, "");
  const source = pattern
    .split("*")
    .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join("[^/]*");
  return new RegExp(`^${source}$`, process.platform === "win32" ? "i" : "").test(rel);
}

// The Target of a break or decision as record-break and record-decision write it: a local file relative to cwd
// with forward slashes and no leading ./, a URL as written.
export function entryTargetForm(target, cwd) {
  return relativeFile(target, cwd) ?? String(target).trim();
}

// Two optional entry Targets name the same file: both absent, or the same page.
export function sameEntryTarget(a, b, cwd) {
  const blank = (t) => t === undefined || t === null || String(t).trim() === "";
  return blank(a) || blank(b) ? blank(a) && blank(b) : sameTarget(a, b, cwd);
}

// The goals of this page in file order: an exact Target, or the glob of an options goal that covers it.
export function matchGoals(md, target, cwd) {
  return (md?.goals ?? []).filter((g) => g.target && (isOptionsGoal(g) ? globMatches(g.target, target, cwd) : sameTarget(g.target, target, cwd)));
}

const norm = (s) => String(s ?? "").trim().toLowerCase();

// Applies the declared breaks of the goals of this page to the findings. `unapplied` lists the breaks
// that did nothing and why: any break whose rule id is not in knownIds, and each break of a goal of this
// page that was not applied. A break of another page, or one whose Target names another file, is not listed.
export function applyBreaks(findings, breaks, goals, rules, knownIds, target, cwd) {
  const pieces = new Set(goals.map((g) => norm(g.piece)));
  const known = knownIds ? new Set([...knownIds].map(norm)) : null;
  const here = (b) => !b.target || sameTarget(b.target, target, cwd);
  const live = breaks.filter((b) => (b.status === "kept" || b.status === "trying") && pieces.has(norm(b.piece)) && here(b));
  const applied = new Set();
  const out = findings.map((f) => {
    if (f.level !== "fail" && f.level !== "hint") {
      return f;
    }
    const brk = live.find((b) => norm(b.rule) === norm(f.ruleId));
    if (!brk) {
      return f;
    }
    const rule = rules.find((r) => norm(r.id) === norm(f.ruleId));
    if (rule?.origin === "norm") {
      return { ...f, evidence: [...(f.evidence ?? []), `A declared break on ${brk.piece} does not waive a norm, so this stays a fail and the break was not applied.`] };
    }
    applied.add(brk);
    return {
      ...f,
      level: "break",
      message: [`Declared break (${brk.status}):`, brk.effect, brk.check ? `Check: ${brk.check}` : ""].filter((p) => p !== "").join(" "),
      evidence: [f.message, ...(f.evidence ?? [])],
    };
  });
  const appliedRules = new Set([...applied].map((b) => norm(b.rule)));
  const unapplied = [];
  for (const b of breaks) {
    let reason = null;
    if (b.status === "superseded") {
      continue;
    }
    if (known && !known.has(norm(b.rule))) {
      reason = "unknown rule id";
    } else if (!pieces.has(norm(b.piece)) || !here(b)) {
      continue;
    } else if (b.status === "reverted") {
      reason = "status is reverted";
    } else if (b.status !== "kept" && b.status !== "trying") {
      reason = "no status";
    } else if (rules.find((r) => norm(r.id) === norm(b.rule))?.origin === "norm") {
      reason = "a norm is never waived";
    } else if (!applied.has(b) && !appliedRules.has(norm(b.rule))) {
      const rule = rules.find((r) => norm(r.id) === norm(b.rule));
      reason = rule && !rule.measure ? "not measured by check-design" : "no fail or hint for this rule on this page";
    }
    if (reason) {
      unapplied.push({ rule: b.rule, piece: b.piece, reason });
    }
  }
  return { findings: out, applied: [...applied], unapplied };
}

// Applies the declared moves of the goals of this page, after applyBreaks. A hint whose rule lists
// declared_by is explained by a decision "<move> followed|broken" or a live break (trying or kept) on the
// move, of a goal of this page, with no Target or this Target. Only where the finding measured the move
// (moves[move].holds) does the hint become level declared; elsewhere it stays a hint and says why.
// The original message always stays as the first evidence line of a declared finding. notHeld lists every
// move read here that did not hold, with the piece it was declared for and absent: true when the move is not on the page.
export function applyDeclarations(findings, md, goals, rules, target, cwd) {
  const pieces = new Set(goals.map((g) => norm(g.piece)));
  const here = (e) => pieces.has(norm(e.piece)) && (!e.target || sameTarget(e.target, target, cwd));
  const declarationOf = (move) => {
    const d = (md?.decisions ?? []).find((x) => norm(x.rule) === norm(move) && (x.action === "followed" || x.action === "broken") && here(x));
    if (d) {
      return { piece: d.piece, by: "decision", text: d.decision };
    }
    const b = (md?.breaks ?? []).find((x) => norm(x.rule) === norm(move) && (x.status === "trying" || x.status === "kept") && here(x));
    return b ? { piece: b.piece, by: "break", text: b.effect } : null;
  };
  const applied = [];
  const notHeld = [];
  const out = findings.map((f) => {
    if (f.level !== "hint") {
      return f;
    }
    const rule = rules.find((r) => norm(r.id) === norm(f.ruleId));
    for (const move of rule?.declared_by ?? []) {
      const found = declarationOf(move);
      if (!found) {
        continue;
      }
      const read = f.moves?.[move];
      if (!read) {
        return { ...f, evidence: [`${move} is declared for ${found.piece}, but the move was not measured here.`, ...(f.evidence ?? [])] };
      }
      if (!read.holds) {
        notHeld.push({ ruleId: f.ruleId, move, piece: found.piece, width: f.width, ...(read.absent ? { absent: true } : {}) });
        if (read.absent) {
          return { ...f, evidence: [`${move} is declared for ${found.piece}, but here ${read.detail}, so the move is not on this page at this width.`, ...(f.evidence ?? [])] };
        }
        return { ...f, evidence: [`${move} is declared for ${found.piece}, but here ${read.detail}, so it reads as the move's excess, not the move.`, ...(f.evidence ?? [])] };
      }
      applied.push({ ruleId: f.ruleId, move, piece: found.piece, width: f.width, by: found.by, text: found.text });
      return { ...f, level: "declared", message: `Declared move ${move} (${found.text}). Measured: ${read.detail}.`, evidence: [f.message, ...(f.evidence ?? [])] };
    }
    return f;
  });
  return { findings: out, applied, notHeld };
}

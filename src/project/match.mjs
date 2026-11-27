import { createHash } from "node:crypto";
import { toUrl } from "../browser.mjs";

// A page identity string: file URLs decoded, web URLs by origin + path (no trailing slash) + query.
export function identity(target, cwd) {
  const url = toUrl(target, cwd);
  if (/^file:/i.test(url)) {
    let decoded = url;
    try {
      decoded = decodeURIComponent(url);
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
// identity. Every written form that sameTarget treats as equal gives the same key.
export function targetKey(target, cwd) {
  const text = String(target).trim();
  const hash = createHash("sha1").update(identity(text, cwd)).digest("hex").slice(0, 10);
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

export function matchGoals(md, target, cwd) {
  return (md?.goals ?? []).filter((g) => g.target && sameTarget(g.target, target, cwd));
}

const norm = (s) => String(s ?? "").trim().toLowerCase();

// Applies the declared breaks of the goals of this page to the findings. `unapplied` lists the breaks
// that did nothing and why: any break whose rule id is not in knownIds, and each break of a goal of this
// page that was not applied. A break of another page is not listed.
export function applyBreaks(findings, breaks, goals, rules, knownIds) {
  const pieces = new Set(goals.map((g) => norm(g.piece)));
  const known = knownIds ? new Set([...knownIds].map(norm)) : null;
  const live = breaks.filter((b) => (b.status === "kept" || b.status === "trying") && pieces.has(norm(b.piece)));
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
    if (known && !known.has(norm(b.rule))) {
      reason = "unknown rule id";
    } else if (!pieces.has(norm(b.piece))) {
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

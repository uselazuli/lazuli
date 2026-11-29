import { measureIds, needsThreshold } from "../measure/registry.mjs";

// When a rule applies. check is for norm checks that run with every area (accessibility).
export const MOMENTS = ["create", "review", "adapt", "signal", "check"];
export const ORIGINS = ["source", "norm", "hypothesis", "project"];
export const STATUSES = ["active", "hypothesis"];

const REQUIRED_STRINGS = [
  "area",
  "skill",
  "rule",
  "why",
  "source",
  "when_to_break",
  "break_effect",
  "test",
  "example",
  "counterexample",
];

const ID_RE = /^[A-Z]{2}\d{1,3}$/;
const HYPOTHESIS_RE = /^H\d{1,3}$/;

const isText = (v) => typeof v === "string" && v.trim() !== "";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const AREA_RE = /^[a-z]+(-[a-z]+)*$/;
const PREFIX_RE = /^[A-Z]{2}$/;
const NAME_MAX = 60;
const TITLE_MAX = 40;
const SUMMARY_MAX = 200;

export function validateArea(manifest, folder) {
  if (!isObject(manifest)) {
    return { ok: false, errors: ["manifest must be an object"] };
  }
  const errors = [];

  if (manifest.area === undefined) {
    errors.push("area is required");
  } else if (typeof manifest.area !== "string" || !AREA_RE.test(manifest.area)) {
    errors.push(`area must match /${AREA_RE.source}/`);
  } else if (manifest.area !== folder) {
    errors.push(`area must equal the folder name ${folder}`);
  }

  for (const [key, max] of [["title", TITLE_MAX], ["summary", SUMMARY_MAX]]) {
    if (manifest[key] === undefined) {
      errors.push(`${key} is required`);
    } else if (!isText(manifest[key])) {
      errors.push(`${key} must be a non-empty string`);
    } else if (manifest[key].length > max) {
      errors.push(`${key} must be at most ${max} characters`);
    }
  }

  if (manifest.order === undefined) {
    errors.push("order is required");
  } else if (!Number.isInteger(manifest.order)) {
    errors.push("order must be an integer");
  }

  const p = manifest.prefixes;
  if (p === undefined) {
    errors.push("prefixes is required");
  } else if (!Array.isArray(p) || p.length === 0) {
    errors.push("prefixes must be a non-empty array");
  } else {
    if (!p.every((x) => typeof x === "string" && PREFIX_RE.test(x))) {
      errors.push(`prefixes must each match /${PREFIX_RE.source}/`);
    }
    if (new Set(p).size !== p.length) {
      errors.push("prefixes must not repeat");
    }
  }

  const s = manifest.skills;
  if (s === undefined) {
    errors.push("skills is required");
  } else if (!Array.isArray(s) || !s.every((x) => typeof x === "string" && x !== "")) {
    errors.push("skills must be an array of folder names");
  }

  return { ok: errors.length === 0, errors };
}

// A learned rule's threshold is read by the style measurer: it needs a selector, a property and a limit.
function styleThresholdErrors(t) {
  if (!isObject(t)) {
    return ["threshold must be an object for style.value"];
  }
  const errors = [];
  for (const key of ["selector", "property"]) {
    if (typeof t[key] !== "string" || t[key].trim() === "") {
      errors.push(`threshold.${key} must be text`);
    }
  }
  const finite = (v) => typeof v === "number" && Number.isFinite(v);
  if (t.forbid !== undefined && !(Array.isArray(t.forbid) && t.forbid.every((x) => typeof x === "string"))) {
    errors.push("threshold.forbid must be a list of text");
  }
  for (const key of ["min", "max"]) {
    if (t[key] !== undefined && !finite(t[key])) {
      errors.push(`threshold.${key} must be a number`);
    }
  }
  if (t.forbid === undefined && t.min === undefined && t.max === undefined) {
    errors.push("threshold needs forbid (a list of text), min or max (a number)");
  }
  return errors;
}

export function validateRule(rule) {
  if (!isObject(rule)) {
    return { ok: false, errors: ["rule must be an object"] };
  }
  const errors = [];

  if (rule.id === undefined) {
    errors.push("id is required");
  } else if (typeof rule.id !== "string" || !ID_RE.test(rule.id)) {
    errors.push(`id must match /${ID_RE.source}/`);
  }

  for (const key of REQUIRED_STRINGS) {
    if (rule[key] === undefined || rule[key] === null || rule[key] === "") {
      errors.push(`${key} is required`);
    } else if (!isText(rule[key])) {
      errors.push(`${key} must be a non-empty string`);
    }
  }

  // Optional parts of a composition move (ui area): when it works and when it becomes excess.
  for (const key of ["works_when", "excess_when"]) {
    if (rule[key] !== undefined && !isText(rule[key])) {
      errors.push(`${key} must be a non-empty string`);
    }
  }

  // The moves (create rules) whose declaration can explain this rule's finding; the loader checks they exist.
  if (rule.declared_by !== undefined) {
    const d = rule.declared_by;
    if (!Array.isArray(d) || d.length === 0 || !d.every((x) => typeof x === "string" && ID_RE.test(x))) {
      errors.push("declared_by must be a non-empty list of rule ids");
    }
  }

  if (rule.name === undefined || rule.name === null || rule.name === "") {
    errors.push("name is required");
  } else if (!isText(rule.name)) {
    errors.push("name must be a non-empty string");
  } else if (rule.name.length > NAME_MAX) {
    errors.push(`name must be at most ${NAME_MAX} characters`);
  }

  if (rule.moment === undefined) {
    errors.push("moment is required");
  } else if (!MOMENTS.includes(rule.moment)) {
    errors.push(`moment must be one of ${MOMENTS.join("|")}`);
  }

  if (rule.origin === undefined) {
    errors.push("origin is required");
  } else if (!ORIGINS.includes(rule.origin)) {
    errors.push(`origin must be one of ${ORIGINS.join("|")}`);
  }

  if (rule.measure !== undefined && !measureIds().includes(rule.measure)) {
    errors.push(`measure must be one of ${measureIds().join("|")}`);
  }

  if (rule.measure !== undefined && measureIds().includes(rule.measure) && rule.threshold === undefined && needsThreshold(rule.measure)) {
    errors.push(`measure ${rule.measure} needs a threshold`);
  }

  if (rule.status !== undefined && !STATUSES.includes(rule.status)) {
    errors.push(`status must be one of ${STATUSES.join("|")}`);
  }

  if (rule.hypothesis !== undefined) {
    const h = rule.hypothesis;
    const ids = Array.isArray(h) ? h : [h];
    const ok =
      ids.length > 0 && ids.every((x) => typeof x === "string" && HYPOTHESIS_RE.test(x));
    if (!ok) {
      errors.push(`hypothesis must match /${HYPOTHESIS_RE.source}/`);
    }
  }
  if (rule.status === "hypothesis" && rule.hypothesis === undefined) {
    errors.push("status hypothesis needs a hypothesis id");
  }

  // The threshold keys that rest on the rule's hypothesis ids, on a rule that is not itself a hypothesis (ES5).
  if (rule.hypothesis_keys !== undefined) {
    const k = rule.hypothesis_keys;
    const t = rule.threshold;
    const ok = Array.isArray(k) && k.length > 0 && isObject(t) && k.every((x) => typeof x === "string" && Object.hasOwn(t, x));
    if (!ok) {
      errors.push("hypothesis_keys must be a non-empty list of threshold keys");
    }
    if (rule.hypothesis === undefined) {
      errors.push("hypothesis_keys needs a hypothesis id");
    }
  }

  if (rule.threshold !== undefined) {
    const t = rule.threshold;
    if (!(typeof t === "number" && Number.isFinite(t)) && !isObject(t)) {
      errors.push("threshold must be a number or an object");
    }
    if (rule.origin !== "norm" && rule.origin !== "project" && rule.status !== "hypothesis") {
      errors.push("threshold needs origin norm or project, or status hypothesis");
    }
    if (rule.measure === "style.value") {
      errors.push(...styleThresholdErrors(t));
    }
  }

  return { ok: errors.length === 0, errors };
}

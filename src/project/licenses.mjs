import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

export const KIT_POLICY_FILE = fileURLToPath(new URL("../../policy/licenses.yaml", import.meta.url));
const UNLISTED = "This license is not in the license policy; read its terms before shipping.";
const RANK = { allow: 0, warn: 1, block: 2 };

// The project's .lazuli/policy/licenses.yaml when present, else the kit's. { policy, file }.
export async function loadLicensePolicy(cwd = process.cwd()) {
  const own = path.join(path.resolve(cwd), ".lazuli", "policy", "licenses.yaml");
  for (const file of [own, KIT_POLICY_FILE]) {
    let text;
    try {
      text = await readFile(file, "utf8");
    } catch (err) {
      if (err?.code === "ENOENT" && file === own) {
        continue;
      }
      throw err;
    }
    let policy;
    try {
      policy = YAML.parse(text.replace(/^﻿/, ""));
    } catch (err) {
      throw new Error(`${file} is not valid YAML: ${err.message}`);
    }
    return { policy: policy ?? {}, file };
  }
}

// Text and match read alike: lower case, every run of spaces, -, _ and + as one space ("Commons-Clause+MIT").
const loose = (s) => String(s).toLowerCase().replace(/[\s_+-]+/g, " ").trim();
const names = (text, m) => loose(text).includes(loose(m));
const list = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v.map(String) : [String(v)]);

// The class of one license text that is a single id or free text such as "MIT + Commons Clause".
function classifyTerm(text, policy) {
  const allow = list(policy.allow?.ids);
  const block = list(policy.block?.ids);
  const warns = Array.isArray(policy.warn) ? policy.warn : [];
  const known = [...allow, ...warns.flatMap((w) => list(w?.ids)), ...block];
  const find = (ids, word) => ids.find((id) => id.toLowerCase() === word.toLowerCase());
  const ids = [];
  for (const word of text.split(/[\s+,;/]+/)) {
    const id = find(known, word);
    if (id && !ids.includes(id)) {
      ids.push(id);
    }
  }
  if (list(policy.block?.match).some((m) => names(text, m))) {
    return { class: "block", message: null, ids };
  }
  const exact = find(known, text.trim());
  if (exact) {
    if (find(allow, exact)) {
      return { class: "allow", message: null, ids };
    }
    const rule = warns.find((w) => find(list(w?.ids), exact));
    return rule ? { class: "warn", message: rule.message ?? null, ids } : { class: "block", message: null, ids };
  }
  const rule = warns.find((w) => list(w?.match).some((m) => names(text, m)));
  if (rule) {
    return ids.some((id) => find(block, id)) ? { class: "block", message: null, ids } : { class: "warn", message: rule.message ?? null, ids };
  }
  return policy.block?.unknown === false ? { class: "warn", message: UNLISTED, ids } : { class: "block", message: null, ids };
}

// An SPDX expression as a tree: { or: [...] }, { and: [...] } or { id }. Null when the text is not one.
function parseSpdx(text) {
  const tokens = text.replace(/[()]/g, " $& ").trim().split(/\s+/);
  let at = 0;
  const word = (w) => tokens[at]?.toUpperCase() === w;
  const term = () => {
    if (tokens[at] === "(") {
      at++;
      const inner = expr();
      if (inner === null || tokens[at] !== ")") {
        return null;
      }
      at++;
      return inner;
    }
    const id = tokens[at];
    if (id === undefined || id === ")" || ["AND", "OR", "WITH"].includes(id.toUpperCase()) || !/^[A-Za-z0-9.+-]+$/.test(id)) {
      return null;
    }
    at++;
    if (word("WITH")) {
      at++;
      if (tokens[at] === undefined || !/^[A-Za-z0-9.-]+$/.test(tokens[at])) {
        return null;
      }
      at++;
    }
    return { id };
  };
  const chain = (op, next) => () => {
    const parts = [next()];
    while (parts[parts.length - 1] !== null && word(op)) {
      at++;
      parts.push(next());
    }
    return parts.includes(null) ? null : parts.length === 1 ? parts[0] : { [op.toLowerCase()]: parts };
  };
  const and = chain("AND", term);
  const expr = chain("OR", and);
  const tree = expr();
  return tree !== null && at === tokens.length ? tree : null;
}

function judge(node, policy) {
  if (node.id !== undefined) {
    return classifyTerm(node.id, policy);
  }
  const parts = (node.or ?? node.and).map((n) => judge(n, policy));
  const pick = node.or ? Math.min(...parts.map((p) => RANK[p.class])) : Math.max(...parts.map((p) => RANK[p.class]));
  const chosen = parts.find((p) => RANK[p.class] === pick);
  return { class: chosen.class, message: chosen.message, ids: [...new Set(parts.flatMap((p) => p.ids))] };
}

// { class: "allow" | "warn" | "block", message, ids }. An SPDX expression is read with OR as the most permissive
// of its licenses and AND as the strictest; WITH <exception> keeps the class of its license. Anything else is read
// as one text: a block match blocks it, a warn match warns it, otherwise it is unknown.
export function classifyLicense(text, policy) {
  const written = String(text ?? "").trim();
  if (written === "") {
    return policy.block?.unknown === false ? { class: "warn", message: UNLISTED, ids: [] } : { class: "block", message: null, ids: [] };
  }
  const tree = parseSpdx(written);
  return tree === null ? classifyTerm(written, policy) : judge(tree, policy);
}

// True when a block comes from no blocked id and no block match: the text names no license the policy knows.
export function isUnknownLicense(text, policy) {
  const judged = classifyLicense(text, policy);
  const block = list(policy.block?.ids).map((id) => id.toLowerCase());
  return (
    judged.class === "block" &&
    !judged.ids.some((id) => block.includes(id.toLowerCase())) &&
    !list(policy.block?.match).some((m) => names(String(text ?? ""), m))
  );
}

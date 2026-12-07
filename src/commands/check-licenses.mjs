import { readFile } from "node:fs/promises";
import path from "node:path";
import { readLazuliMd } from "../project/lazuli-md.mjs";
import { classifyLicense, isUnknownLicense, loadLicensePolicy } from "../project/licenses.mjs";

export class CheckLicensesError extends Error {
  constructor(message) {
    super(message);
    this.name = "CheckLicensesError";
    this.code = "CHECK_LICENSES_INPUT";
  }
}

const RANK = { allow: 0, warn: 1, block: 2 };
const collapse = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const norm = (s) => collapse(s).toLowerCase();
// Licenses compared loosely: case, parentheses and runs of spaces, -, _ and + do not count.
const loose = (s) => String(s ?? "").toLowerCase().replace(/[()]/g, " ").replace(/[\s_+-]+/g, " ").trim();
// A license expression with the order of its OR and AND parts sorted, so "Apache-2.0 OR MIT" reads as
// "MIT OR Apache-2.0". Text that is not an expression (such as "MIT + Commons Clause") reads loosely as it is.
function canonical(text) {
  const tokens = String(text ?? "").replace(/[()]/g, " $& ").trim().split(/\s+/).filter((x) => x !== "");
  let at = 0;
  const word = (w) => tokens[at]?.toUpperCase() === w;
  const leaf = () => {
    if (tokens[at] === "(") {
      at++;
      const inner = or();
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
    let read = loose(id);
    if (word("WITH")) {
      at++;
      if (tokens[at] === undefined || tokens[at] === "(" || tokens[at] === ")") {
        return null;
      }
      read += ` with ${loose(tokens[at++])}`;
    }
    return read;
  };
  const level = (op, next) => () => {
    const parts = [next()];
    while (parts[parts.length - 1] !== null && word(op)) {
      at++;
      parts.push(next());
    }
    if (parts.includes(null)) {
      return null;
    }
    return parts.length === 1 ? parts[0] : `(${[...new Set(parts)].sort().join(` ${op.toLowerCase()} `)})`;
  };
  const and = level("AND", leaf);
  const or = level("OR", and);
  const tree = or();
  return tree !== null && at === tokens.length ? tree : loose(text);
}
// An npm package name, scoped or not, so a name can never lead out of node_modules.
const NPM_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i;

async function readJson(file) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT" || err?.code === "ENOTDIR") {
      return { missing: true };
    }
    return { unreadable: err?.code ?? String(err) };
  }
  try {
    return { value: JSON.parse(text.replace(/^﻿/, "")) };
  } catch (err) {
    return { error: err.message };
  }
}

// The license an installed package declares: `license` as a string, or the `type` of a `license` object;
// a `licenses` array reads as an OR of its types. Returns the texts to judge (one, or the OR parts).
function declaredLicense(pkg) {
  const typeOf = (v) => (typeof v === "string" ? v : v && typeof v === "object" && typeof v.type === "string" ? v.type : "");
  if (pkg?.license !== undefined) {
    return [collapse(typeOf(pkg.license))];
  }
  if (Array.isArray(pkg?.licenses)) {
    const types = pkg.licenses.map((l) => collapse(typeOf(l))).filter((t) => t !== "");
    return types.length > 0 ? types : [""];
  }
  return [""];
}

// The four classes the report uses: allowed, warned, blocked, unknown (a block that names no license the policy knows).
function judge(parts, policy) {
  const judged = parts.map((text) => ({ text, ...classifyLicense(text, policy) }));
  const best = Math.min(...judged.map((j) => RANK[j.class]));
  const chosen = judged.find((j) => RANK[j.class] === best);
  if (chosen.class === "block") {
    return { class: judged.every((j) => isUnknownLicense(j.text, policy)) ? "unknown" : "blocked", message: null };
  }
  return { class: chosen.class === "allow" ? "allowed" : "warned", message: chosen.message ?? null };
}

// Reads package.json (dependencies, then devDependencies), node_modules/<name>/package.json for each, and the
// ## Libraries log of LAZULI.md. File reads only. A library logged as approved or unblocked that package.json does
// not declare (a registry install that copies files) is judged by its License: line.
export async function checkLicenses({ cwd = process.cwd() } = {}) {
  const root = path.resolve(cwd);
  const { policy, file: policyFile } = await loadLicensePolicy(root);
  const manifest = await readJson(path.join(root, "package.json"));
  if (manifest.unreadable !== undefined) {
    throw new CheckLicensesError(`package.json could not be read (${manifest.unreadable}).`);
  }
  if (manifest.error !== undefined) {
    throw new CheckLicensesError(`package.json is not valid JSON: ${manifest.error}`);
  }
  const md = await readLazuliMd(root);
  if (manifest.missing && md === null) {
    throw new CheckLicensesError("No package.json and no LAZULI.md here, so there is nothing to check. Run it in the project folder.");
  }
  const libraries = md?.libraries ?? [];
  const entryOf = (name) => libraries.find((l) => norm(l.name) === norm(name));
  const declared = [];
  for (const kind of ["dependencies", "devDependencies"]) {
    const deps = manifest.value?.[kind];
    if (deps && typeof deps === "object" && !Array.isArray(deps)) {
      for (const name of Object.keys(deps)) {
        if (!declared.some((d) => d.name === name)) {
          declared.push({ name, kind });
        }
      }
    }
  }
  const packages = [];
  for (const { name, kind } of declared) {
    const entry = entryOf(name);
    const logged = entry ? collapse(entry.license) : null;
    let installed = false;
    let parts;
    let problem = null;
    if (NPM_NAME.test(name)) {
      const pkg = await readJson(path.join(root, "node_modules", ...name.split("/"), "package.json"));
      if (!pkg.missing) {
        installed = true;
        if (pkg.unreadable !== undefined) {
          problem = "package.json could not be read";
        } else if (pkg.error !== undefined) {
          problem = "package.json is not valid JSON";
        }
        parts = problem === null ? declaredLicense(pkg.value) : [""];
      }
    }
    if (!installed) {
      parts = [logged ?? ""];
    }
    const license = parts.join(" OR ");
    const disagrees = installed && logged !== null && logged !== "" && canonical(logged) !== canonical(license);
    const reason = reasonOf(entry);
    // An unblock is given for the license logged with it. It still counts when the package declares no license
    // (the license was read at the repository), never when the installed package now declares another one.
    const unblocked = reason !== null && (!installed || license === "" || (logged !== "" && !disagrees));
    packages.push({ name, declared: kind, installed, license, logged, ...judge(parts, policy), unblocked, reason, disagrees, problem });
  }
  for (const entry of libraries) {
    if ((entry.status === "approved" || entry.status === "unblocked") && !declared.some((d) => norm(d.name) === norm(entry.name))) {
      const license = collapse(entry.license);
      const reason = reasonOf(entry);
      packages.push({ name: entry.name, declared: null, installed: false, license, logged: license, ...judge([license], policy), unblocked: reason !== null, reason, disagrees: false, problem: null });
    }
  }
  const failing = packages.some((p) => (p.class === "blocked" || p.class === "unknown") && !p.unblocked);
  return { policyFile, packages, exit: failing ? 1 : 0 };
}

// The person's reason when the entry is unblocked with one, else null.
function reasonOf(entry) {
  return entry?.status === "unblocked" && collapse(entry.reason) !== "" ? collapse(entry.reason) : null;
}

const shown = (license) => (license === "" ? "(none)" : license);

// Text: the policy file, one line per package, then the counts.
export function formatCheckLicenses(r) {
  const out = [`License policy: ${r.policyFile}`];
  for (const p of r.packages) {
    const parts = [p.class, p.name, shown(p.license)];
    if (p.message) parts.push(p.message);
    if (p.problem) parts.push(p.problem);
    if (p.declared !== null && !p.installed) parts.push("not installed");
    if (p.declared === null) parts.push("read from LAZULI.md");
    if (p.disagrees) parts.push(`LAZULI.md says ${p.logged}, the installed package says ${shown(p.license)}`);
    const held = p.class === "blocked" || p.class === "unknown";
    if (p.unblocked && held) parts.push(`unblocked: ${p.reason}`);
    if (p.reason !== null && !p.unblocked && held) parts.push(`the unblock was given for ${shown(p.logged)}, not for ${shown(p.license)}`);
    out.push(parts.join("  "));
  }
  const count = (c) => r.packages.filter((p) => p.class === c).length;
  const n = r.packages.length;
  const unblocked = r.packages.filter((p) => p.unblocked && (p.class === "blocked" || p.class === "unknown")).length;
  out.push(`${n} package${n === 1 ? "" : "s"}: ${count("allowed")} allowed, ${count("warned")} warned, ${count("blocked")} blocked, ${count("unknown")} unknown, ${unblocked} unblocked.`);
  return out.join("\n");
}

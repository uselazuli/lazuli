import { access, readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { parseHypotheses } from "./hypotheses.mjs";
import { validateArea, validateRule } from "./schema.mjs";

export const KIT_RULES_DIR = fileURLToPath(new URL("../../rules", import.meta.url));

export class RulesDirNotFoundError extends Error {
  constructor(dir, message = `Rules folder not found: ${dir}`) {
    super(message);
    this.name = "RulesDirNotFoundError";
    this.code = "RULES_DIR_NOT_FOUND";
  }
}

const YAML_FILE_RE = /\.ya?ml$/;

async function listYaml(dir, { flat = false } = {}) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!flat) {
        files.push(...(await listYaml(full)));
      }
    } else if (
      entry.isFile() &&
      YAML_FILE_RE.test(entry.name) &&
      !entry.name.startsWith("_")
    ) {
      files.push(full);
    }
  }
  return files.sort();
}

async function readText(file) {
  return (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch (err) {
    if (err?.code === "ENOENT" || err?.code === "ENOTDIR") {
      return false;
    }
    throw err;
  }
}

// Reads and validates every rule file under dir. Problems are pushed, not thrown.
// File names in messages are relative to base; seen tracks ids across calls.
async function collectRules(dir, { base = dir, seen = new Map(), problems, flat = false }) {
  const rules = [];
  for (const file of await listYaml(dir, { flat })) {
    const name = relative(base, file) || file;
    let parsed;
    try {
      parsed = YAML.parse(await readText(file));
    } catch (err) {
      problems.push(`${name}: invalid YAML (${err.message})`);
      continue;
    }
    // A file with kind: data holds numbers a measurer reads (rules/ui/variety-markers.yaml), not rules.
    if (parsed && !Array.isArray(parsed) && parsed.kind === "data") continue;
    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of items) {
      const { ok, errors } = validateRule(item);
      if (!ok) {
        const label = item && item.id ? ` (${item.id})` : "";
        problems.push(`${name}${label}: ${errors.join("; ")}`);
        continue;
      }
      if (seen.has(item.id)) {
        problems.push(`${name}: duplicate id ${item.id} (also in ${seen.get(item.id)})`);
        continue;
      }
      seen.set(item.id, name);
      rules.push(item);
    }
  }
  return rules;
}

export async function loadRules(dir) {
  const problems = [];
  const rules = await collectRules(dir, { problems });
  if (problems.length > 0) {
    throw new Error(`Invalid rules:\n${problems.join("\n")}`);
  }
  return rules;
}

const PROJECT_AREA = {
  area: "project",
  title: "Learned rules",
  summary: "Rules this project learned from corrections, written by remember-this.",
  order: 1000,
  prefixes: ["LR"],
  skills: [],
};

// Each declared_by id of a rule must be a rule of the kit with moment create (a move).
function declaredByProblems(own, kit) {
  const problems = [];
  for (const rule of own) {
    for (const id of rule.declared_by ?? []) {
      const move = kit.find((r) => r.id === id);
      if (!move) {
        problems.push(`${rule.id}: declared_by ${id} is not a rule of the kit`);
      } else if (move.moment !== "create") {
        problems.push(`${rule.id}: declared_by ${id} is not a create rule`);
      }
    }
  }
  return problems;
}

export async function loadKit({ dirs, projectDir }) {
  const problems = [];
  const seen = new Map();
  const areas = [];
  const rules = [];
  const hypotheses = new Map();
  const areaNames = new Set();
  const prefixOwner = new Map();

  for (const dir of dirs) {
    if (!(await exists(dir))) {
      throw new RulesDirNotFoundError(dir);
    }
    if (!(await stat(dir)).isDirectory()) {
      throw new RulesDirNotFoundError(dir, `Rules path is not a folder: ${dir}`);
    }
    const entries = await readdir(dir, { withFileTypes: true });
    const looseFiles = entries
      .filter((e) => e.isFile() && YAML_FILE_RE.test(e.name))
      .map((e) => e.name)
      .sort();
    if (looseFiles.length > 0) {
      problems.push(
        `${dir}: rule files sit directly in this folder (${looseFiles.join(", ")}); each area needs its own folder with _area.yaml`,
      );
    }
    const folders = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();

    for (const folder of folders) {
      const areaDir = join(dir, folder);
      const manifestFile = join(areaDir, "_area.yaml");
      if (!(await exists(manifestFile))) {
        problems.push(`${folder}: missing _area.yaml`);
        continue;
      }

      let manifest;
      try {
        manifest = YAML.parse(await readText(manifestFile));
      } catch (err) {
        problems.push(`${folder}/_area.yaml: invalid YAML (${err.message})`);
        continue;
      }
      const check = validateArea(manifest, folder);
      if (!check.ok) {
        problems.push(`${folder}/_area.yaml: ${check.errors.join("; ")}`);
        continue;
      }

      if (areaNames.has(folder)) {
        problems.push(`area ${folder} is defined twice`);
        continue;
      }
      areaNames.add(folder);

      for (const prefix of manifest.prefixes) {
        if (prefixOwner.has(prefix)) {
          problems.push(`prefix ${prefix} is claimed by ${prefixOwner.get(prefix)} and ${folder}`);
        } else {
          prefixOwner.set(prefix, folder);
        }
      }

      let hyp = new Map();
      const hypFile = join(areaDir, "HYPOTHESES.md");
      if (await exists(hypFile)) {
        try {
          hyp = parseHypotheses(await readText(hypFile));
        } catch (err) {
          problems.push(`${folder}/HYPOTHESES.md: ${err.message}`);
        }
      }
      hypotheses.set(folder, hyp);

      areas.push({
        area: folder,
        title: manifest.title,
        summary: manifest.summary,
        order: manifest.order,
        prefixes: manifest.prefixes,
        skills: manifest.skills,
        dir: areaDir,
      });

      const own = await collectRules(areaDir, { base: dir, seen, problems });
      for (const rule of own) {
        let ok = true;
        if (rule.area !== folder) {
          problems.push(`${rule.id}: area must be ${folder}`);
          ok = false;
        }
        const prefix = rule.id.slice(0, 2);
        if (!manifest.prefixes.includes(prefix)) {
          problems.push(`${rule.id}: prefix ${prefix} is not listed in ${folder}/_area.yaml`);
          ok = false;
        }
        if (rule.hypothesis !== undefined) {
          const ids = Array.isArray(rule.hypothesis) ? rule.hypothesis : [rule.hypothesis];
          for (const id of ids) {
            if (!hyp.has(id)) {
              problems.push(`${rule.id}: hypothesis ${id} is not in ${folder}/HYPOTHESES.md`);
              ok = false;
            }
          }
        }
        if (ok) {
          rules.push(rule);
        }
      }
    }
  }

  problems.push(...declaredByProblems(rules, rules));
  if (problems.length > 0) {
    throw new Error(`Invalid rules:\n${problems.join("\n")}`);
  }

  const projectProblems = [];
  if (projectDir && (await exists(projectDir)) && !(await stat(projectDir)).isDirectory()) {
    projectProblems.push(`${projectDir}: the project rules path is not a folder`);
  } else if (projectDir && (await exists(projectDir))) {
    const projectRules = await collectRules(projectDir, { seen, problems: projectProblems, flat: true });
    const kept = [];
    for (const rule of projectRules) {
      const errs = [];
      if (rule.area !== "project") {
        errs.push(`${rule.id}: area must be project`);
      }
      if (!rule.id.startsWith("LR")) {
        errs.push(`${rule.id}: a learned rule id must start with LR`);
      }
      if (rule.origin === "norm") {
        errs.push(`${rule.id}: a learned rule cannot be a norm`);
      }
      errs.push(...declaredByProblems([rule], [...rules, ...projectRules]));
      if (errs.length > 0) {
        projectProblems.push(...errs);
      } else {
        kept.push(rule);
      }
    }
    if (kept.length > 0) {
      areas.push({ ...PROJECT_AREA, dir: projectDir });
      rules.push(...kept);
    }
  }

  areas.sort((a, b) => a.order - b.order || a.area.localeCompare(b.area));
  return { areas, rules, hypotheses, projectProblems };
}

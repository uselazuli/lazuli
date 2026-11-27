// Writes one docs page per kit area from its rule data and notes, the areas index and the README areas block.
// Run: node scripts/gen-area-docs.mjs (write) or node scripts/gen-area-docs.mjs --check (compare, exit 1 when stale).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import YAML from "yaml";
import { loadKit } from "../src/rules/load.mjs";
import { MOMENTS } from "../src/rules/schema.mjs";

const MOMENT_LABELS = { create: "Create", review: "Review", adapt: "Adapt", signal: "Signals", check: "Checks" };
const START = "<!-- areas:start -->";
const END = "<!-- areas:end -->";

const lf = (s) => String(s).replace(/\r\n/g, "\n");

// Folds newlines to spaces; escapes < and > outside backtick spans.
export function mdText(s) {
  const folded = String(s).replace(/[ \t]*\r?\n[ \t]*/g, " ").trim();
  return folded
    .split(/(`[^`]*`)/)
    .map((part) => (part.startsWith("`") && part.endsWith("`") && part.length > 1 ? part : part.replace(/</g, "&lt;").replace(/>/g, "&gt;")))
    .join("");
}

export function mdCell(s) {
  return mdText(s).replace(/\|/g, "\\|");
}

const idsOf = (h) => (h === undefined ? [] : Array.isArray(h) ? h : [h]);

function originText(rule) {
  const ids = idsOf(rule.hypothesis);
  if (rule.status === "hypothesis" || rule.origin === "hypothesis") {
    return ids.length > 0 ? `Hypothesis ${ids.join(", ")}` : "Hypothesis";
  }
  const base = rule.origin === "norm" ? "Norm" : rule.origin === "source" ? "Published source" : "Project";
  return ids.length > 0 ? `${base}, with hypothesis ${ids.join(", ")}` : base;
}

// Numeric keys are a cutoff; a list of phrases is a list, never a cutoff. On a rule that is not a hypothesis
// but carries hypothesis ids, the keys in hypothesis_keys are labelled with those ids, never as its cutoff.
function thresholdText(rule) {
  const t = rule.threshold;
  if (typeof t === "number") return `cutoff \`${t}\``;
  const ids = idsOf(rule.hypothesis);
  const split = rule.status !== "hypothesis" && rule.origin !== "hypothesis" && ids.length > 0;
  if (split && rule.hypothesis_keys === undefined) {
    throw new Error(`${rule.id}: a rule with hypothesis ids and a threshold needs hypothesis_keys to split its threshold`);
  }
  const hypKeys = new Set(split ? rule.hypothesis_keys : []);
  const nums = [];
  const hyp = [];
  const lists = [];
  for (const [k, v] of Object.entries(t)) {
    if (Array.isArray(v)) lists.push(`list \`${k}\`: ${v.map((x) => mdText(x)).join(", ")}`);
    else if (hypKeys.has(k)) hyp.push(`${k} ${v}`);
    else nums.push(`${k} ${v}`);
  }
  const parts = [];
  if (nums.length > 0) parts.push(`cutoff \`${nums.join(", ")}\``);
  if (hyp.length > 0) parts.push(`hypothesis ${ids.join(", ")} \`${hyp.join(", ")}\``);
  parts.push(...lists);
  return parts.join(", ");
}

function checkedBy(rule) {
  if (!rule.measure) return "your agent or a reviewer";
  const parts = ["check-design", `\`${rule.measure}\``];
  if (rule.threshold !== undefined) parts.push(thresholdText(rule));
  return parts.join(", ");
}

function renderRule(rule) {
  const out = [`#### ${rule.id} ${mdText(rule.name)}`, "", mdText(rule.rule), ""];
  const bullets = [
    ["Why", rule.why],
    ["Origin", originText(rule), true],
    ["Source", rule.source],
    ["When to break", rule.when_to_break],
    ["Effect of the break", rule.break_effect],
    ["Test", rule.test],
    ["Example", rule.example],
    ["Counterexample", rule.counterexample],
    ["Works when", rule.works_when],
    ["Excess when", rule.excess_when],
    ["Checked by", checkedBy(rule), true],
  ];
  for (const [label, value, raw] of bullets) {
    if (value === undefined) continue;
    out.push(`- ${label}: ${raw ? value : mdText(value)}`);
  }
  out.push("");
  return out;
}

export function renderAreaPage({ area, rules, hypotheses, skills, notes }) {
  const out = [`# ${mdText(area.title)}`, "", mdText(area.summary), "", "Skills:", ""];
  for (const s of skills) out.push(`- \`${s.name}\`: ${mdText(s.description)}`);
  out.push("", "## How it runs", "", lf(notes).trim(), "", "## Rules", "");
  for (const moment of MOMENTS) {
    const own = rules.filter((r) => r.moment === moment);
    if (own.length === 0) continue;
    out.push(`### ${MOMENT_LABELS[moment]}`, "");
    for (const r of own) out.push(...renderRule(r));
  }
  if (hypotheses && hypotheses.size > 0) {
    out.push("## Hypotheses", "", "| ID | Principle | Candidate limit | How to validate |", "| --- | --- | --- | --- |");
    for (const h of hypotheses.values()) out.push(`| ${h.id} | ${mdCell(h.principle)} | ${mdCell(h.limit)} | ${mdCell(h.validate)} |`);
    out.push("");
  }
  out.push(
    `Generated from rules/${area.area}/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/${area.area}.md, then run node scripts/gen-area-docs.mjs.`,
    "",
  );
  return out.join("\n");
}

export function renderIndex(areas, stats) {
  const out = ["# Areas", "", "| Area | What it covers | Rules | Checked by check-design | Hypotheses |", "| --- | --- | --- | --- | --- |"];
  for (const a of areas) {
    const s = stats.get(a.area);
    out.push(`| [${mdCell(a.title)}](${a.area}.md) | ${mdCell(a.summary)} | ${s.rules} | ${s.measured} | ${s.hypotheses} |`);
  }
  out.push("");
  return out.join("\n");
}

export function renderReadmeAreas(areas) {
  const out = areas.map((a) => `- **${mdText(a.title)}** (\`${a.area}\`): ${mdText(a.summary)} [Rules and how it runs](docs/areas/${a.area}.md)`);
  out.push("", "All areas: [docs/areas](docs/areas/README.md).");
  return out.join("\n");
}

async function readOrNull(file) {
  try {
    return await readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") return null;
    throw err;
  }
}

async function skillInfo(root, name) {
  const text = lf(await readFile(join(root, "skills", name, "SKILL.md"), "utf8")).replace(/^﻿/, "");
  const lines = text.split("\n");
  const end = lines.indexOf("---", 1);
  const block = lines[0] === "---" && end > 0 ? lines.slice(1, end) : [];
  // Strict YAML: invalid frontmatter stops the generator instead of being guessed at.
  const front = YAML.parse(block.join("\n"));
  return { name, description: front?.description ?? "" };
}

function spliceReadme(readme, block) {
  const text = lf(readme);
  const s = text.indexOf(START);
  const e = text.indexOf(END);
  if (s < 0 || e < s) return null;
  return `${text.slice(0, s + START.length)}\n${block}\n${text.slice(e)}`;
}

export async function writeAreaDocs({ root, check = false }) {
  const kit = await loadKit({ dirs: [join(root, "rules")] });
  const areas = kit.areas.filter((a) => a.area !== "project");
  const outputs = new Map();
  const missingNotes = [];
  const stats = new Map();

  for (const area of areas) {
    const notesPath = `docs/areas/notes/${area.area}.md`;
    const notes = await readOrNull(join(root, notesPath));
    if (notes === null) {
      missingNotes.push(notesPath);
      continue;
    }
    const rules = kit.rules.filter((r) => r.area === area.area);
    const hypotheses = kit.hypotheses.get(area.area) ?? new Map();
    const skills = [];
    for (const name of area.skills) skills.push(await skillInfo(root, name));
    stats.set(area.area, { rules: rules.length, measured: rules.filter((r) => r.measure).length, hypotheses: hypotheses.size });
    outputs.set(`docs/areas/${area.area}.md`, renderAreaPage({ area, rules, hypotheses, skills, notes }));
  }

  const written = [];
  const stale = [];
  if (missingNotes.length > 0) return { written, stale, missingNotes };

  outputs.set("docs/areas/README.md", renderIndex(areas, stats));
  const readme = await readOrNull(join(root, "README.md"));
  const spliced = readme === null ? null : spliceReadme(readme, renderReadmeAreas(areas));
  if (spliced === null) {
    if (check) stale.push("README.md");
    else throw new Error(`README.md has no ${START} ... ${END} block`);
  } else {
    outputs.set("README.md", spliced);
  }

  for (const [path, text] of outputs) {
    const current = await readOrNull(join(root, path));
    if (current !== null && lf(current) === text) continue;
    if (check) {
      stale.push(path);
    } else {
      await mkdir(join(root, path, ".."), { recursive: true });
      await writeFile(join(root, path), text);
      written.push(path);
    }
  }
  return { written, stale, missingNotes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const check = process.argv.includes("--check");
  const { written, stale, missingNotes } = await writeAreaDocs({ root, check });
  for (const p of missingNotes) console.error(`${p} is missing: write how this area runs`);
  if (missingNotes.length > 0) process.exit(1);
  if (check) {
    for (const p of stale) console.error(`stale: ${p}`);
    process.exit(stale.length > 0 ? 1 : 0);
  }
  for (const p of written) console.log(`wrote ${p}`);
}

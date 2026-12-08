#!/usr/bin/env node
// Manual behavior harness. NOT part of `npm test`: it calls `claude -p` and costs tokens.
// For each case it runs two arms and saves the answers for a human to compare:
//   with     the Lazuli plugin loaded (--plugin-dir <repo root>)
//   without  all skills disabled (--disable-slash-commands)
// Usage: node evals/behavior/run.mjs [--case <id>]... [--area <name>]...  (default: all cases)
// The prompt goes to claude on stdin, so no shell quoting touches it.
// Importing this file calls no model: the run happens only when it is the script node was started with.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");
const outDir = path.join(here, "out");

// Cases whose id is in `ids` or whose area is in `areas`; all cases when both are empty.
export function selectCases(cases, { ids = [], areas = [] } = {}) {
  if (ids.length === 0 && areas.length === 0) return cases;
  const knownIds = cases.map((c) => c.id);
  const knownAreas = [...new Set(cases.map((c) => c.area))];
  const unknown = [...ids.filter((i) => !knownIds.includes(i)), ...areas.filter((a) => !knownAreas.includes(a))];
  if (unknown.length) {
    throw new Error(`No case matches: ${unknown.join(", ")}. Known cases: ${knownIds.join(", ")}. Known areas: ${knownAreas.join(", ")}.`);
  }
  return cases.filter((c) => ids.includes(c.id) || areas.includes(c.area));
}

const USAGE = "Usage: node evals/behavior/run.mjs [--case <id>]... [--area <name>]...";

function main() {
  const cases = JSON.parse(fs.readFileSync(path.join(here, "cases.json"), "utf8"));
  const ids = [];
  const areas = [];
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--case" && argv[i + 1]) {
      ids.push(argv[++i]);
    } else if (argv[i] === "--area" && argv[i + 1]) {
      areas.push(argv[++i]);
    } else {
      console.error(USAGE);
      process.exit(1);
    }
  }
  let selected;
  try {
    selected = selectCases(cases, { ids, areas });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }

  const lookup = spawnSync(process.platform === "win32" ? "where" : "which", ["claude"], { encoding: "utf8" });
  const found = lookup.status === 0 ? lookup.stdout.split(/\r?\n/).filter(Boolean) : [];
  if (found.length === 0) {
    console.error("evals/behavior/run.mjs needs the `claude` CLI on your PATH. Install Claude Code, then run this again.");
    process.exit(1);
  }

  // Prefer a real executable. A .cmd or .bat shim needs a shell, so quote every argument ourselves.
  const exe = found.find((f) => /\.exe$/i.test(f)) ?? found.find((f) => /\.(cmd|bat)$/i.test(f)) ?? found[0];
  const needsShell = /\.(cmd|bat)$/i.test(exe);
  const quote = (a) => '"' + String(a).replace(/"/g, '\\"') + '"';

  const ARMS = {
    with: ["--plugin-dir", repoRoot],
    without: ["--disable-slash-commands"],
  };

  let failures = 0;
  for (const c of selected) {
    for (const [arm, flags] of Object.entries(ARMS)) {
      process.stdout.write(`${c.id} / ${arm} ... `);
      const args = ["-p", ...flags];
      const opts = { input: c.prompt, encoding: "utf8", timeout: 5 * 60 * 1000 };
      const r = needsShell
        ? spawnSync(quote(exe), args.map(quote), { ...opts, shell: true })
        : spawnSync(exe, args, opts);
      const dir = path.join(outDir, c.id);
      fs.mkdirSync(dir, { recursive: true });
      if (r.error || r.status !== 0) {
        failures++;
        const why = r.error ? `spawn error: ${r.error.message}` : `exit ${r.status}`;
        console.log(`failed (${why})`);
        fs.writeFileSync(path.join(dir, `${arm}.md`), `Run failed (${why}).\n\n${r.stdout ?? ""}\n${r.stderr ?? ""}\n`);
        continue;
      }
      fs.writeFileSync(path.join(dir, `${arm}.md`), r.stdout);
      console.log("saved");
    }
  }

  console.log(`\nOutputs are in ${path.relative(process.cwd(), outDir) || outDir}. Compare with.md and without.md per case against "look_for" in cases.json.`);
  process.exit(failures ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

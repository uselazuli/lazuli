// Regenerates tests/fixtures/snapshots/defects-findings.json from the current
// checkDesign output on defects.html. Run it only when a change alters behavior
// on purpose. Line format: "<width> <ruleId> <level>", sorted, unique, color
// rule ids only, so areas added later do not break the snapshot.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkDesign } from "../src/commands/check-design.mjs";

export const SNAPSHOT_WIDTHS = [1440, 390];
export const COLOR_RULE_ID = /^(PA|RV|CX|ES)\d+$/;

export function snapshotLines(findings) {
  const lines = findings
    .filter((f) => COLOR_RULE_ID.test(f.ruleId))
    .map((f) => `${f.width} ${f.ruleId} ${f.level}`);
  return [...new Set(lines)].sort();
}

export async function currentSnapshot(options = {}) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-snap-"));
  try {
    const target = fileURLToPath(new URL("../tests/fixtures/pages/defects.html", import.meta.url));
    const result = await checkDesign({ target, widths: SNAPSHOT_WIDTHS, cwd, ...options });
    return snapshotLines(result.findings);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const lines = await currentSnapshot();
  const out = fileURLToPath(new URL("../tests/fixtures/snapshots/defects-findings.json", import.meta.url));
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, JSON.stringify(lines, null, 2) + "\n");
  console.log(`wrote ${lines.length} lines to ${out}`);
}

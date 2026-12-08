import { readLazuliMd } from "../project/lazuli-md.mjs";
import { gateStatus } from "../project/gate.mjs";

export class NoLazuliMdError extends Error {
  constructor() {
    super("No LAZULI.md here. Run start-project first.");
    this.name = "NoLazuliMdError";
    this.code = "NO_LAZULI_MD";
  }
}

export async function checkGoals({ cwd = process.cwd(), target } = {}) {
  const md = await readLazuliMd(cwd);
  if (md === null) {
    throw new NoLazuliMdError();
  }
  const gate = await gateStatus({ cwd, md, ...(target ? { target } : {}) });
  gate.notes.push(...md.problems.map((p) => `LAZULI.md: ${p}`));
  return gate;
}

// Says what was recorded, by whom and when. It never says an effect was achieved, only what the reviewer judged.
export function formatGate(gate) {
  const lines = [`Mode: ${gate.mode}`, ""];
  if (gate.goals.length === 0) {
    lines.push("No goals to check.");
  } else {
    lines.push("Goals:");
    for (const g of gate.goals) {
      let text = `  ${g.piece} [${g.status}]`;
      if (g.status === "pending") {
        text += `, pending: ${g.reason}`;
      } else if (g.verdict) {
        text += `, review ${g.verdict}`;
        if (g.reviewer) {
          text += ` by ${g.reviewer}`;
        }
        if (g.reviewedAt) {
          text += ` on ${g.reviewedAt}`;
        }
      }
      lines.push(text);
    }
  }
  if (gate.items.length > 0) {
    lines.push("", "Open points:", ...gate.items.map((i) => `  - ${i}`));
  }
  if (gate.notes.length > 0) {
    lines.push("", "Notes:", ...gate.notes.map((n) => `  - ${n}`));
  }
  if (gate.passed) {
    lines.push("", "Gate passed: every goal with a Target has a fresh approved review.");
  } else {
    lines.push("", gate.mode === "delegate" ? "Gate open. Delivery waits until these checks pass." : "Gate open. You decide whether to deliver.");
  }
  return lines.join("\n");
}

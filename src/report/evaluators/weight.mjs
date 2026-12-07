import { makeFinding } from "../finding.mjs";

// The opening of every weight.order message about a guessed main action (no data-primary).
const GUESS = "The first button-like element found";

// Where the main action sits against the first view, in page px, when the measure has it.
function place(p) {
  if (![p.top, p.bottom, p.viewportPx].every(Number.isFinite)) return "";
  return p.top < p.viewportPx
    ? ` Its bottom edge is at ${p.bottom} px of the ${p.viewportPx} px first view.`
    : ` It starts at ${p.top} px, below the ${p.viewportPx} px first view.`;
}

function weightOrder(rule, m) {
  const w = m.weight;
  if (!w) return null;
  const p = w.primary;
  if (!p) {
    return makeFinding(rule, m.width, "hint", "No main action was detected in the first view. Mark it with data-primary.");
  }
  // Without data-primary the main action is a guess; say so instead of stating it as fact.
  const who = p.explicit ? `The main action (${p.selector})` : `${GUESS} (${p.selector})`;
  const exact = p.explicit ? "" : " Mark your main action with data-primary to make this exact.";
  const where = place(p);
  if (p.rank === null || p.rank === undefined) {
    return makeFinding(rule, m.width, "hint", `${who} is not visible in the first view.${exact}${where}`);
  }
  if (p.rank > 1) {
    const stronger = (w.order ?? []).slice(0, Math.min(3, p.rank - 1)).map((o) => o.label);
    const list = stronger.length ? `; stronger: ${stronger.join(", ")}.` : ".";
    return makeFinding(rule, m.width, "hint", `${who} ranks ${p.rank} in visual weight${list}${exact}${where}`);
  }
  return makeFinding(rule, m.width, "pass", `${who} is the most prominent element.${exact}${where}`);
}

// When the main action is guessed (no data-primary) and the guess differs between widths (label or href), every
// weight.order finding on a guess gains one evidence line naming the guess at each width. Pure.
export function noteGuessChanges(findings, measures) {
  const guesses = measures
    .filter((m) => m.weight?.primary && !m.weight.primary.explicit)
    .map((m) => ({ width: m.width, label: m.weight.primary.label, href: m.weight.primary.href ?? null }));
  const differs = guesses.some((g) => g.label !== guesses[0].label || g.href !== guesses[0].href);
  if (!differs) return findings;
  const line = `The guessed main action differs between widths: ${guesses.map((g) => `"${g.label}" at ${g.width} px`).join(", ")}. Mark it with data-primary.`;
  const guessed = new Set(guesses.map((g) => g.width));
  return findings.map((f) =>
    guessed.has(f.width) && f.message.startsWith(GUESS) ? { ...f, evidence: [...f.evidence, line] } : f,
  );
}

export const weightEvaluators = { "weight.order": weightOrder };

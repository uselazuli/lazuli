// The distance between two page fingerprints (src/variety/fingerprint.mjs): a weighted sum over the fields,
// between 0 (the same) and 1 (different in every field). The weights are our claim, fixed before any page was
// measured (hypothesis H16 of the ui area), and sum to 1.
import { AXES } from "../look/load.mjs";
import { hueBandCount } from "./fingerprint.mjs";

export const WEIGHTS = { axes: 0.3, sequence: 0.2, elements: 0.1, display: 0.1, text: 0.05, hue: 0.1, hero: 0.15 };

// Edit distance between two token lists: insertions, deletions and substitutions, each 1.
export function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

const sequenceDistance = (a = [], b = []) => {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 0 : levenshtein(a, b) / longest;
};

const jaccardDistance = (a = [], b = []) => {
  const x = new Set(a);
  const y = new Set(b);
  const union = new Set([...x, ...y]).size;
  if (union === 0) return 0;
  const shared = [...x].filter((v) => y.has(v)).length;
  return 1 - shared / union;
};

// The first family of a font-family value, unquoted and lowercased; "" for none.
const firstFamily = (value) => String(value ?? "").split(",")[0].trim().replace(/^["']|["']$/g, "").trim().toLowerCase();

// Bands of GR10's width; they wrap around, so band 0 and the last band are neighbors.
const hueDistance = (a, b) => {
  const na = a === "neutral" || a === undefined || a === null;
  const nb = b === "neutral" || b === undefined || b === null;
  if (na || nb) return na && nb ? 0 : 1;
  const BANDS = hueBandCount();
  const gap = Math.abs(a - b) % BANDS;
  const around = Math.min(gap, BANDS - gap);
  return around === 0 ? 0 : around === 1 ? 0.5 : 1;
};

export function distance(a, b) {
  const differing = AXES.filter((axis) => (a?.axes?.[axis] ?? null) !== (b?.axes?.[axis] ?? null)).length;
  const fonts = (role) => (firstFamily(a?.fonts?.[role]) === firstFamily(b?.fonts?.[role]) ? 0 : 1);
  const hero = (a?.hero ?? null) === (b?.hero ?? null) ? 0 : 1;
  return (
    (WEIGHTS.axes * differing) / AXES.length +
    WEIGHTS.sequence * sequenceDistance(a?.sequence, b?.sequence) +
    WEIGHTS.elements * jaccardDistance(a?.elements, b?.elements) +
    WEIGHTS.display * fonts("display") +
    WEIGHTS.text * fonts("text") +
    WEIGHTS.hue * hueDistance(a?.hue, b?.hue) +
    WEIGHTS.hero * hero
  );
}

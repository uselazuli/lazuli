const ID_RE = /^H\d{1,3}$/;

// Reads the rows of the markdown tables in an area's HYPOTHESES.md.
// A row counts when its first cell is an id like H3 (or matches idRe); columns are
// id, principle, candidate limit, how to validate.
export function parseHypotheses(text, { idRe = ID_RE } = {}) {
  const map = new Map();
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) {
      continue;
    }
    const cells = trimmed.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    if (!idRe.test(cells[0])) {
      continue;
    }
    if (map.has(cells[0])) {
      throw new Error(`duplicate hypothesis ${cells[0]}`);
    }
    map.set(cells[0], {
      id: cells[0],
      principle: cells[1] ?? "",
      limit: cells[2] ?? "",
      validate: cells[3] ?? "",
    });
  }
  return map;
}

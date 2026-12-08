// Display limit, not a rule cutoff: evidence lines shown per finding; a last line says how many were left out.
export const MAX_EVIDENCE = 5;
export const listed = (lines) =>
  lines.length > MAX_EVIDENCE ? [...lines.slice(0, MAX_EVIDENCE), `and ${lines.length - MAX_EVIDENCE} more`] : lines;

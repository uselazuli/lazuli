const ORDER = { fail: 0, hint: 1, break: 2, declared: 3, pass: 4 };

// Rules that share a measure give identical findings; show them once with all rule ids.
function group(rows) {
  const map = new Map();
  for (const f of rows) {
    const key = JSON.stringify([f.level, f.message, f.evidence ?? [], f.measuredAt ?? null, f.screens ?? null]);
    const g = map.get(key);
    if (g) {
      g.ruleIds.push(f.ruleId);
      g.names.push(f.name);
    } else {
      map.set(key, { level: f.level, message: f.message, evidence: f.evidence ?? [], ruleIds: [f.ruleId], names: [f.name], measuredAt: f.measuredAt, screens: f.screens });
    }
  }
  return [...map.values()];
}

// "RV2, ES5  Name: message" when the rules share a name, else each id with its own name.
function label(g) {
  const names = g.names.filter(Boolean);
  if (names.length === 0) return `${g.ruleIds.join(", ")}  ${g.message}`;
  if (new Set(names).size === 1) return `${g.ruleIds.join(", ")}  ${names[0]}: ${g.message}`;
  return `${g.ruleIds.map((id, i) => (g.names[i] ? `${id} (${g.names[i]})` : id)).join(", ")}  ${g.message}`;
}

// Each rule counts once, at its worst level across widths.
function ruleCounts(findings) {
  const worst = new Map();
  for (const f of findings) {
    const cur = worst.get(f.ruleId);
    if (cur === undefined || ORDER[f.level] < ORDER[cur]) worst.set(f.ruleId, f.level);
  }
  const counts = { fail: 0, hint: 0, break: 0, declared: 0, pass: 0 };
  for (const level of worst.values()) counts[level] = (counts[level] ?? 0) + 1;
  return counts;
}

const at = (widths) => `at ${widths.join(", ")} px`;
// A finding measured once for the whole check (reflow at its rule width) names that width, not the check widths.
// A site finding compares several screens: "across 3 screens at 1440 px".
const atOf = (g) => (Array.isArray(g.screens) ? `across ${g.screens.length} screens ` : "") + at(g.measuredAt ?? g.widths);

// Group per width first (shared measures), then merge identical groups across widths.
function mergeAcrossWidths(findings, widths) {
  const merged = new Map();
  for (const width of widths) {
    for (const g of group(findings.filter((f) => f.width === width))) {
      const key = JSON.stringify([g.level, g.message, g.evidence, g.ruleIds, g.measuredAt ?? null, g.screens ?? null]);
      const m = merged.get(key);
      if (m) m.widths.push(width);
      else merged.set(key, { ...g, widths: [width] });
    }
  }
  return [...merged.values()];
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// A result without areas (v0.1 shape) is split by the area each finding carries.
function blocksFor(result) {
  if (Array.isArray(result.areas)) {
    const blocks = result.areas.map((a) => ({ ...a, findings: result.findings.filter((f) => f.area === a.area) }));
    const known = new Set(result.areas.map((a) => a.area));
    const stray = result.findings.filter((f) => !known.has(f.area));
    if (stray.length > 0) blocks.push({ area: null, title: "Other", findings: stray });
    return blocks;
  }
  const blocks = [];
  for (const f of result.findings) {
    const name = f.area ?? null;
    let block = blocks.find((b) => b.area === name);
    if (!block) {
      block = { area: name, title: name ? capitalize(name) : "Other", findings: [] };
      blocks.push(block);
    }
    block.findings.push(f);
  }
  const other = blocks.findIndex((b) => b.area === null);
  if (other > -1) blocks.push(...blocks.splice(other, 1));
  return blocks;
}

export function formatReport(result) {
  const { findings, hasLazuliMd, target, asset, measures = [], siteMeasures = [], screens = [], siteSkipped = false, reportPath, copiedTo, mode, goals = [], effects = [], unmatchedGoals = 0, problems = [], projectProblems = [], uncheckedNorms = [], unappliedBreaks = [] } = result;
  // On an asset run a width is a size label ("1200x630", "512 to 16").
  const widths = [...new Set([...measures.map((m) => m.width), ...findings.map((f) => f.width)])];
  const allMeasures = [...measures, ...siteMeasures];

  // A page run leaves out an area whose measured rules all read assets, unless it has a finding.
  const blocks = blocksFor(result)
    .filter((b) => !(b.assetOnly && b.findings.length === 0))
    .map((b) => ({ ...b, groups: mergeAcrossWidths(b.findings, widths) }));
  const total = ruleCounts(findings);
  const failedCount = new Set(allMeasures.flatMap((m) => Object.keys(m.errors ?? {}))).size;
  const failedText = failedCount > 0 ? `${failedCount} measurer${failedCount === 1 ? "" : "s"} failed` : "";
  const top =
    findings.length === 0
      ? `Nothing was measured${failedText ? `, ${failedText}` : ""}.`
      : `${total.fail} fail, ${total.hint} hint, ${total.pass} pass${total.break > 0 ? `, ${total.break} break` : ""}${total.declared > 0 ? `, ${total.declared} declared` : ""} (rules)${failedText ? `, ${failedText}` : ""}`;
  const lines = [`Lazuli design check: ${top}`];
  if (uncheckedNorms.length > 0) {
    lines.push(`Norms and learned rules not checked because their measurer failed: ${uncheckedNorms.join(", ")}.`);
  }
  if (asset) {
    lines.push(`Asset: ${asset.target} (${asset.kind === "piece" ? (asset.raster ? "piece, raster" : "piece") : "symbol"})`);
  } else if (target) {
    lines.push(`Target: ${target}`);
  }
  // Only when site measures ran: with no site rule selected, nothing is marked "across".
  if (screens.length > 1 && siteMeasures.length > 0) {
    lines.push(`Page findings are for the target. Findings marked "across" compare ${screens.length} screens: ${screens.join(", ")}.`);
  }
  // A report written before the names were kept has only siteSkipped, which then meant coherence.
  const notAcross = result.siteNotMeasured ?? (siteSkipped ? ["coherence"] : []);
  if (notAcross.length > 0) {
    const names = notAcross.length < 2 ? notAcross[0] : `${notAcross.slice(0, -1).join(", ")} and ${notAcross.at(-1)}`;
    // "terms" reads as a plural noun.
    const many = notAcross.length > 1 || notAcross[0] === "terms";
    lines.push(`${capitalize(names)} across screens ${many ? "were" : "was"} not measured: ${many ? "they need" : "it needs"} two or more screens (give more targets or use --site).`);
  }
  // A symbol whose measurer read no size has the label "no size read", printed without "px".
  if (widths.length) lines.push(`${asset ? "Sizes" : "Widths"}: ${widths.join(", ")}${widths.every((w) => /\d$/.test(String(w))) ? " px" : ""}`);
  if (asset?.written?.length) lines.push(`Files written: ${asset.written.join(", ")}`);
  if (asset?.blindSheet) lines.push(`Blind look sheet (GR5, the only path to give a fresh agent): ${asset.blindSheet}`);

  const declared = [];
  if (hasLazuliMd && mode) declared.push(`Mode: ${mode}`);
  if (goals.length > 0) {
    declared.push("Goals for this page and their recorded check:");
    for (const [i, g] of goals.entries()) {
      const v = (x) => (x ? x : "not set");
      // effects and goals come from the same match, in the same order.
      const e = effects.length === goals.length ? effects[i] : effects.find((x) => x.piece === g.piece);
      const status = e ? ` [${e.status}]${e.verdict ? `, review ${e.verdict}` : ""}` : "";
      declared.push(`  ${g.piece}: understand ${v(g.understand)}; feel ${v(g.feel)}; do ${v(g.do)}${status}`);
      if (g.rhythm?.length) declared.push(`    Rhythm: ${g.rhythm.join(", ")}`);
      for (const w of g.rhythmByWidth ?? []) declared.push(`    Rhythm up to ${w.upTo}: ${w.beats.join(", ")}`);
    }
  } else if (unmatchedGoals > 0) {
    declared.push(`LAZULI.md has ${unmatchedGoals} ${unmatchedGoals === 1 ? "goal" : "goals"}, none with a Target equal to this page.`);
  }
  if (unappliedBreaks.length > 0) {
    declared.push("Breaks not applied:", ...unappliedBreaks.map((b) => `  ${b.rule} on ${b.piece}: ${b.reason}`));
  }
  if (problems.length > 0) {
    declared.push("LAZULI.md problems:", ...problems.map((p) => `  - ${p}`));
  }
  if (declared.length > 0) lines.push("", ...declared);
  if (projectProblems.length > 0) {
    lines.push("", "Learned rules problems (these rules were skipped):", ...projectProblems.map((p) => `  - ${p}`));
  }

  for (const b of blocks) {
    const counts = ruleCounts(b.findings);
    const count = (level) => counts[level];
    lines.push("");
    const failedNote = b.failed?.length ? `${b.failed.join(", ")} measurer failed, see notes` : "";
    if (b.measured === 0 && b.findings.length === 0) {
      lines.push(failedNote ? `${b.title}: ${failedNote}.` : `${b.title}: no rule of this area is measured by check-design yet.`);
      continue;
    }
    const coverage =
      b.rules === undefined
        ? ""
        : ` (${b.measured} of ${b.rules} rules measured here; ${failedNote ? `${failedNote}; ` : ""}the others are checked by your agent or by people)`;
    const brk = `${count("break") > 0 ? `, ${count("break")} break` : ""}${count("declared") > 0 ? `, ${count("declared")} declared` : ""}`;
    lines.push(`${b.title}: ${count("fail")} fail, ${count("hint")} hint, ${count("pass")} pass${brk}${coverage}`);

    const shown = b.groups.filter((g) => g.level !== "pass").sort((a, c) => ORDER[a.level] - ORDER[c.level]);
    for (const g of shown) {
      lines.push(`  ${g.level.padEnd(4)}  ${label(g)} (${atOf(g)})`);
      for (const e of g.evidence) lines.push(`          ${e}`);
    }

    const passBy = new Map();
    for (const g of b.groups.filter((x) => x.level === "pass")) {
      const key = atOf(g);
      const ids = passBy.get(key) ?? new Set();
      for (const id of g.ruleIds) ids.add(id);
      passBy.set(key, ids);
    }
    for (const [key, ids] of passBy) lines.push(`  pass  ${[...ids].join(", ")} (${key})`);
  }

  // Measurement notes, once each, with the widths they came from when not all.
  const notes = new Map();
  // Notes about the asset itself (--size on a symbol) hold for every size.
  for (const n of asset?.notes ?? []) notes.set(n, [...widths]);
  for (const m of allMeasures) {
    const found = [];
    for (const [name, value] of Object.entries(m)) {
      if (name === "width" || name === "errors") continue;
      for (const n of value?.notes ?? []) found.push(`${name}: ${n}`);
    }
    for (const [name, message] of Object.entries(m.errors ?? {})) {
      found.push(`${name}: ${name} measurer failed: ${message}`);
    }
    for (const n of found) {
      const ws = notes.get(n) ?? [];
      ws.push(m.width);
      notes.set(n, ws);
    }
  }
  if (notes.size) {
    lines.push("", "Notes:");
    for (const [n, ws] of notes) lines.push(`  - ${n}${ws.length < widths.length ? ` (${at(ws)})` : ""}`);
  }

  if (reportPath) lines.push("", `Full report (JSON): ${reportPath}`);
  if (copiedTo) lines.push(`Report also written to ${copiedTo}`);
  if (!hasLazuliMd) {
    lines.push("", "Tip: run lazuli start-project (or /lazuli start-project in your agent) to record your goals.");
  }
  return lines.join("\n");
}

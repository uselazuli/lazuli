import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";
import { NO_SCROLL_NOTE, isUnreadNote } from "../../measure/rhythm.mjs";

// No comparison with the map on a page that does not scroll (F12) or whose sections were not all read
// (below the cap): the map describes the whole page.
const notComparable = (r) => (r.notes ?? []).some((n) => n === NO_SCROLL_NOTE || isUnreadNote(n));

const hasNumbers = (t, keys) => t && typeof t === "object" && keys.every((k) => Number.isFinite(t[k]));
const pct = (v) => `${Math.round(v * 100)}%`;
const ratio = (v) => (v === Infinity ? "no lower bound (the smallest is 0)" : `${Math.round(v * 100) / 100}x`);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
// The line a map was read from, when it is a Rhythm up to line: " (Rhythm up to 1024)"; nothing for the plain line.
const lineOf = (d) => (Number.isFinite(d.upTo) ? ` (Rhythm up to ${d.upTo})` : "");
const sectionLine = (s) => `${s.selector}: ${s.heightVh} viewports, density ${s.density}, scale ${s.scale ?? "none"}`;

function pace(rule, m) {
  const r = m.rhythm;
  const t = rule.threshold;
  if (!r || !hasNumbers(t, ["minSections", "minHeightRatio", "minDensityRatio"])) return null;
  const sections = r.sections ?? [];
  if (sections.length < t.minSections) return null;
  const heights = sections.map((s) => s.heightVh);
  // Raw densities when the report has them, so the rounding place never decides whether the sparsest is 0.
  const densities = Array.isArray(r.densityRaw) && r.densityRaw.length === sections.length ? r.densityRaw : sections.map((s) => s.density);
  const heightRatio = Math.min(...heights) > 0 ? Math.max(...heights) / Math.min(...heights) : Infinity;
  // A sparsest density of 0 counts as above the cutoff.
  const densityRatio = Math.min(...densities) > 0 ? Math.max(...densities) / Math.min(...densities) : Infinity;
  const evidence = [
    `tallest section: ${ratio(heightRatio)} the shortest (cutoff ${t.minHeightRatio}x)`,
    `densest section: ${ratio(densityRatio)} the sparsest (cutoff ${t.minDensityRatio}x)`,
  ];
  if (heightRatio < t.minHeightRatio && densityRatio < t.minDensityRatio) {
    return makeFinding(rule, m.width, "hint", `The ${sections.length} sections keep one pace: their heights and their densities stay close, so the scroll repeats one beat.`, evidence);
  }
  return makeFinding(rule, m.width, "pass", `The ${sections.length} sections change pace in height or in density.`, evidence);
}

function map(rule, m) {
  const r = m.rhythm;
  if (!r || notComparable(r) || r.optionsOnly) return null;
  if (!r.declared) {
    if (!r.hasGoal) return null;
    return makeFinding(rule, m.width, "hint", "No rhythm map is declared for this page. Add a Rhythm line under its goal in LAZULI.md.");
  }
  const beats = r.declared.beats;
  const sections = r.sections ?? [];
  if (beats.length !== sections.length) {
    return makeFinding(rule, m.width, "hint", `The map${lineOf(r.declared)} declares ${beats.length} beats and the page has ${sections.length} sections.`, listed(sections.map(sectionLine)));
  }
  const mid = median(sections.map((s) => s.density));
  const off = [];
  sections.forEach((s, i) => {
    // A difference within one row of the coverage grid (densityStep) is below what was measured; reports
    // made before 1.0.1 have no densityStep and compare with the median itself.
    const step = Number.isFinite(s.densityStep) ? s.densityStep : 0;
    if (beats[i] === "breathe" && s.density - mid > step) off.push(`${s.selector}: the map says breathe and its density ${s.density} is above the median ${mid}`);
    if (beats[i] === "accelerate" && mid - s.density > step) off.push(`${s.selector}: the map says accelerate and its density ${s.density} is below the median ${mid}`);
  });
  if (off.length) {
    return makeFinding(rule, m.width, "hint", `${off.length} of ${sections.length} sections do not follow the rhythm map of ${r.declared.piece}${lineOf(r.declared)}.`, listed(off));
  }
  return makeFinding(rule, m.width, "pass", `The sections follow the rhythm map of ${r.declared.piece}${lineOf(r.declared)}.`);
}

// When the page has as many sections as the map has beats, each section is a beat, counted down the page by its top
// (not in markup order), and the check is by beat: the largest type must sit in the section the map names. Otherwise
// the sections do not line up with the beats and the check is by scroll position: the map's climax beat sits at
// (index + 0.5) / beats, within maxShift of the type.
function climax(rule, m) {
  const r = m.rhythm;
  const t = rule.threshold;
  if (!r || !r.declared || !r.climax || !hasNumbers(t, ["maxShift"]) || notComparable(r)) return null;
  const beats = r.declared.beats;
  const at = beats.indexOf("climax");
  if (at < 0) return null;
  const declared = (at + 0.5) / beats.length;
  const { position } = r.climax;
  const where = r.sections?.[r.climax.index]?.selector ?? `section ${r.climax.index + 1}`;
  const evidence = [
    `map${lineOf(r.declared)}: climax is beat ${at + 1} of ${beats.length}, at ${pct(declared)} of the page`,
    `measured: the largest type${r.climax.selector ? ` (${r.climax.selector})` : ""} is in ${where}, centered at ${pct(position)} of the page`,
  ];
  if ((r.sections ?? []).length === beats.length) {
    const beat = r.sections.filter((s) => s.top < r.sections[r.climax.index].top).length;
    if (beat !== at) {
      return makeFinding(
        rule,
        m.width,
        "hint",
        `The map${lineOf(r.declared)} puts the climax in beat ${at + 1} of ${beats.length} (${pct(declared)} of the page), but the largest type sits in beat ${beat + 1} (${where}), at ${pct(position)}.`,
        evidence,
      );
    }
    return makeFinding(rule, m.width, "pass", `The largest type sits in beat ${at + 1} of ${beats.length} (${where}), where the map puts the climax.`, evidence);
  }
  if (Math.abs(declared - position) > t.maxShift) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `The map${lineOf(r.declared)} puts the climax at ${pct(declared)} of the page, but the largest type sits at ${pct(position)} (${where}), more than ${pct(t.maxShift)} away.`,
      evidence,
    );
  }
  return makeFinding(rule, m.width, "pass", `The largest type sits at ${pct(position)} of the page, where the map puts the climax (${pct(declared)}).`, evidence);
}

export const rhythmEvaluators = {
  "rhythm.pace": pace,
  "rhythm.map": map,
  "rhythm.climax": climax,
};

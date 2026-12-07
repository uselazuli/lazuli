// The rules against sameness (rules/ui/variety.yaml). They read the variety report, to which check-design adds
// the page fingerprint and what the history holds (src/variety/history.mjs compareWithHistory): recent, the
// other projects of the person's history newest first with their distance; pages, the other pages of the project
// with their sequence. UV4 also reads the type report (fonts rendered) and the color report (first-view colors).
import { makeFinding } from "../finding.mjs";
import { hueBand } from "../../variety/fingerprint.mjs";

const hasNumbers = (t, keys) => t && typeof t === "object" && keys.every((k) => Number.isFinite(t[k]));
const date = (at) => String(at).slice(0, 10);
// Printed at the 4 decimals the history compares at (compareWithHistory), so a distance under the cutoff never
// prints as the cutoff.
const num = (d) => String(Math.round(d * 1e4) / 1e4);

// UV1: the page is at least minDistance from each of the recentProjects newest other projects.
function farFromRecent(rule, m) {
  const v = m.variety;
  const t = rule.threshold;
  if (!Array.isArray(v?.recent) || !hasNumbers(t, ["recentProjects", "minDistance"])) return null;
  const recent = v.recent.slice(0, t.recentProjects);
  if (recent.length === 0) return null;
  const closest = recent.reduce((a, b) => (b.distance < a.distance ? b : a));
  const among = recent.length === 1 ? "the only other project in the history" : `among the last ${recent.length} other projects in the history`;
  const evidence = recent.map((r) => `${date(r.at)}: distance ${num(r.distance)}`);
  if (closest.distance < t.minDistance) {
    return makeFinding(rule, m.width, "hint", `This page is close to a recent project: the project checked on ${date(closest.at)} is at distance ${num(closest.distance)} (cutoff ${t.minDistance}), ${among}.`, evidence);
  }
  const from = recent.length === 1 ? "from the only other project in the history" : `from each of the last ${recent.length} other projects in the history`;
  return makeFinding(rule, m.width, "pass", `This page is at distance ${num(closest.distance)} or more ${from}; the closest was checked on ${date(closest.at)}.`, evidence);
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// UV2: no layout twice in a row on the page, and no other page of the project with the same sequence.
function noRepeatedRun(rule, m) {
  const seq = m.variety?.fingerprint?.sequence;
  if (!Array.isArray(seq) || seq.length === 0) return null;
  const twice = [...new Set(seq.filter((token, i) => i > 0 && token === seq[i - 1]))];
  const shared = (m.variety.pages ?? []).filter((p) => sameList(p.sequence ?? [], seq)).map((p) => p.page);
  const evidence = [`sequence: ${seq.join(", ")}`];
  const parts = [];
  if (twice.length > 0) parts.push(`The layout${twice.length === 1 ? "" : "s"} ${twice.join(", ")} appear${twice.length === 1 ? "s" : ""} twice in a row on this page.`);
  if (shared.length > 0) parts.push(`${shared.join(", ")} share${shared.length === 1 ? "s" : ""} this page's sequence of section layouts.`);
  if (parts.length > 0) return makeFinding(rule, m.width, "hint", parts.join(" "), evidence);
  return makeFinding(rule, m.width, "pass", "No layout appears twice in a row, and no other checked page of this project shares this sequence.", evidence);
}

// UV3: fewer than minMarkers cliché markers on one page.
function cluster(rule, m) {
  const markers = m.variety?.markers;
  const t = rule.threshold;
  if (!Array.isArray(markers) || !hasNumbers(t, ["minMarkers"])) return null;
  const evidence = markers.map((x) => `${x.name}: ${x.at}`);
  const names = markers.map((x) => x.name).join(", ");
  const count = `${markers.length} cliché marker${markers.length === 1 ? "" : "s"} (cutoff ${t.minMarkers}): ${names}.`;
  if (markers.length >= t.minMarkers) return makeFinding(rule, m.width, "hint", `The page stacks ${count}`, evidence);
  if (markers.length === 0) return makeFinding(rule, m.width, "pass", "The page shows no cliché marker.");
  return makeFinding(rule, m.width, "pass", `The page shows ${count}`, evidence);
}

// UV4: the four traits of a frozen look, read from the render. A hint only when all four hold.
function frozen(rule, m) {
  const f = m.variety?.frozen;
  if (!f || !m.type || !m.color) return null;
  const families = m.type.families ?? [];
  const colors = (m.color.area ?? []).filter((a) => /^#[0-9a-f]{6}$/i.test(a.hex ?? ""));
  const surfaces = f.surfaces > 0;
  const traits = [
    {
      holds: surfaces && f.oneRadius === true,
      yes: `every one of the ${f.surfaces} surfaces has the radius ${f.radii?.[0]} px`,
      no: surfaces ? "the surfaces do not share one radius" : "no surface was read",
    },
    {
      holds: surfaces && f.hairline === true && f.elevation === false,
      yes: "every surface has a hairline border and none has a shadow",
      no: surfaces ? "not every surface has a hairline border with no shadow" : null,
    },
    { holds: families.length === 1, yes: `${families[0]?.family} is the only font rendered`, no: "more than one font is rendered" },
    { holds: colors.length > 0 && colors.every((c) => hueBand(c.hex) === "neutral"), yes: "every color of the first view is a neutral gray", no: "not every color of the first view is a neutral gray" },
  ];
  if (traits.every((x) => x.holds)) {
    return makeFinding(rule, m.width, "hint", `The look is frozen: ${traits.map((x) => x.yes).join("; ")}.`, traits.map((x) => x.yes));
  }
  const missing = traits.filter((x) => !x.holds && x.no).map((x) => x.no);
  return makeFinding(rule, m.width, "pass", `The look is not frozen: ${missing.join("; ")}.`, traits.filter((x) => x.holds).map((x) => x.yes));
}

// UV1 and UV2 both read the fingerprint; each rule id has its own reading.
const FINGERPRINT = { UV1: farFromRecent, UV2: noRepeatedRun };

export const varietyEvaluators = {
  "variety.fingerprint": (rule, m) => FINGERPRINT[rule.id]?.(rule, m) ?? null,
  "variety.markers": cluster,
  "variety.frozen": frozen,
};

import { measureColor } from "./color.mjs";
import { measureWeight } from "./weight.mjs";
import { measureType } from "./type.mjs";
import { measureA11y } from "./a11y.mjs";
import { measureStyle } from "./style.mjs";
import { measureLayout } from "./layout.mjs";
import { measureVariety } from "./variety.mjs";
import { a11yEvaluators } from "../report/evaluators/a11y.mjs";
import { colorEvaluators } from "../report/evaluators/color.mjs";
import { weightEvaluators } from "../report/evaluators/weight.mjs";
import { typeEvaluators } from "../report/evaluators/type.mjs";
import { styleEvaluators } from "../report/evaluators/style.mjs";
import { layoutEvaluators } from "../report/evaluators/layout.mjs";
import { varietyEvaluators } from "../report/evaluators/variety.mjs";
import { measureRhythm } from "./rhythm.mjs";
import { rhythmEvaluators } from "../report/evaluators/rhythm.mjs";
import { measureStates } from "./states.mjs";
import { statesEvaluators } from "../report/evaluators/states.mjs";
import { measureCoherence } from "./coherence.mjs";
import { coherenceEvaluators } from "../report/evaluators/coherence.mjs";
import { measureForms } from "./forms.mjs";
import { formsEvaluators } from "../report/evaluators/forms.mjs";
import { measureSymbol } from "./symbol.mjs";
import { symbolEvaluators } from "../report/evaluators/symbol.mjs";
import { finishPiece, measurePiece } from "./piece.mjs";
import { pieceEvaluators } from "../report/evaluators/piece.mjs";
import { measureMotion } from "./motion.mjs";
import { motionEvaluators } from "../report/evaluators/motion.mjs";
import { measureContent } from "./content.mjs";
import { contentEvaluators } from "../report/evaluators/content.mjs";
import { measureTerms } from "./terms.mjs";
import { termsEvaluators } from "../report/evaluators/terms.mjs";
import { measureExtreme } from "./extreme.mjs";
import { extremeEvaluators } from "../report/evaluators/extreme.mjs";
// chart measurer
import { measureChart } from "./chart.mjs";
import { chartEvaluators } from "../report/evaluators/chart.mjs";

// scope "page": run(page, ctx) on one page per width. scope "site": run(pages, ctx) once per width on every
// screen ({ target, page }[], ctx.screens lists them all); evaluators still take (rule, m) with
// m = { width, <name>: report }.
// scope "asset" (check-design --asset only, never on a page run): kind "symbol" or "piece", run(asset, ctx) with
// ctx = { browser, cwd, brand, goals, rules, size, dir }; size is one { width, height } for a piece (run once per
// size) and null for a symbol (run once); dir is assetDir. The report carries written (file paths) and notes;
// a symbol report also carries sizes (the ladder it read). An optional finish(asset, ctx) runs after every size
// with ctx.written (the files this run wrote) and returns { written, notes }: more files and notes for the
// asset. Each run is capped by ASSET_RUN_CAP_MS (ctx.capMs in tests). The width of an asset measure entry is a size label: "<w>x<h>" for a piece,
// "<largest> to <smallest>" for a symbol. Each asset measurer opens and closes its own contexts.
// thresholdIds lists the ids whose rules need a threshold; without it, every id needs one.
export const MEASURERS = [
  {
    name: "color",
    scope: "page",
    ids: ["color.area", "color.contrast", "color.text-chroma", "color.brand"],
    run: (page, ctx) => measureColor(page, ctx),
    evaluators: colorEvaluators,
  },
  {
    name: "weight",
    scope: "page",
    thresholdIds: [],
    ids: ["weight.order"],
    run: (page) => measureWeight(page),
    evaluators: weightEvaluators,
  },
  {
    name: "type",
    scope: "page",
    ids: [
      "type.families",
      "type.fallback",
      "type.line-length",
      "type.body-size",
      "type.line-height",
      "type.scale",
      "type.hierarchy",
      "type.heading-rag",
    ],
    thresholdIds: ["type.families", "type.line-length", "type.body-size", "type.line-height", "type.scale"],
    run: (page, ctx) => measureType(page, ctx),
    evaluators: typeEvaluators,
  },
  {
    name: "a11y",
    scope: "page",
    ids: [
      "a11y.names",
      "a11y.alt",
      "a11y.lang",
      "a11y.title",
      "a11y.headings",
      "a11y.generic-links",
      "a11y.target-size",
      "a11y.focus-visible",
      "a11y.focus-obscured",
      "a11y.reflow",
      "a11y.text-spacing",
      "a11y.decorative-images",
      "a11y.image-treatment",
    ],
    thresholdIds: ["a11y.generic-links", "a11y.target-size", "a11y.reflow", "a11y.text-spacing", "a11y.decorative-images", "a11y.image-treatment"],
    run: (page, ctx) => measureA11y(page, ctx),
    evaluators: a11yEvaluators,
  },
  {
    name: "style",
    scope: "page",
    ids: ["style.value"],
    thresholdIds: ["style.value"],
    run: (page, ctx) => measureStyle(page, ctx),
    evaluators: styleEvaluators,
  },
  {
    name: "layout",
    scope: "page",
    ids: ["layout.scale-contrast", "layout.empty-space", "layout.focal-point", "layout.grid", "layout.sideways"],
    thresholdIds: ["layout.scale-contrast", "layout.empty-space", "layout.focal-point", "layout.grid"],
    run: (page, ctx) => measureLayout(page, ctx),
    evaluators: layoutEvaluators,
  },
  {
    // Reads the shared page at rest and never changes it. Its rules (the ui area's UV rules) bring the evaluators.
    name: "variety",
    scope: "page",
    ids: ["variety.fingerprint", "variety.markers", "variety.frozen"],
    thresholdIds: [],
    // UV4 reads the fonts rendered (type) and the first-view colors (color) next to the variety report.
    needs: ["type", "color"],
    run: (page) => measureVariety(page),
    evaluators: varietyEvaluators,
  },
  {
    name: "rhythm",
    scope: "page",
    ids: ["rhythm.pace", "rhythm.map", "rhythm.climax"],
    thresholdIds: ["rhythm.pace", "rhythm.climax"],
    run: (page, ctx) => measureRhythm(page, ctx),
    evaluators: rhythmEvaluators,
  },
  {
    name: "states",
    scope: "page",
    ids: ["states.hover", "states.active", "states.disabled", "states.invalid"],
    thresholdIds: [],
    run: (page, ctx) => measureStates(page, ctx),
    evaluators: statesEvaluators,
  },
  {
    name: "forms",
    scope: "page",
    ids: ["forms.labels", "forms.autocomplete", "forms.input-mode", "forms.required", "forms.errors", "forms.field-count"],
    thresholdIds: ["forms.field-count"],
    run: (page, ctx) => measureForms(page, ctx),
    evaluators: formsEvaluators,
  },
  // ---- chart measurer (the page measurer right before motion) ----
  {
    // Reads the shared page at every width (charts reflow) and never acts on it.
    name: "chart",
    scope: "page",
    ids: ["chart.baseline", "chart.label-size", "chart.direct-labels", "chart.categories", "chart.cvd"],
    thresholdIds: ["chart.label-size", "chart.categories", "chart.cvd"],
    run: (page, ctx) => measureChart(page, ctx),
    evaluators: chartEvaluators,
  },
  // ---- end chart measurer ----
  {
    // Records at the first width of a run only (null at the others); opens its own pages, never the given one.
    name: "motion",
    scope: "page",
    ids: [
      "motion.micro-duration",
      "motion.transition-duration",
      "motion.easing",
      "motion.properties",
      "motion.sameness",
      "motion.reduced",
      "motion.long-frames",
      "motion.layout-shift",
      "motion.settle",
      "motion.banding",
      "motion.flashes",
      "motion.moving",
    ],
    thresholdIds: [
      "motion.micro-duration",
      "motion.transition-duration",
      "motion.sameness",
      "motion.long-frames",
      "motion.layout-shift",
      "motion.settle",
      "motion.banding",
      "motion.flashes",
      "motion.moving",
    ],
    run: (page, ctx) => measureMotion(page, ctx),
    evaluators: motionEvaluators,
  },
  {
    // Reads the shared page at rest (as coherence does) and never changes it.
    name: "content",
    scope: "page",
    ids: ["content.generic-labels", "content.label-length", "content.label-case", "content.errors"],
    thresholdIds: ["content.generic-labels", "content.label-length", "content.errors"],
    run: (page, ctx) => measureContent(page, ctx),
    evaluators: contentEvaluators,
  },
  {
    // Opens its own pages (a source open, then one script-free guarded context per width); never the given one.
    name: "extreme",
    scope: "page",
    ids: ["extreme.growth", "extreme.long-text", "extreme.empty", "extreme.one", "extreme.many"],
    thresholdIds: ["extreme.growth"],
    run: (page, ctx) => measureExtreme(page, ctx),
    evaluators: extremeEvaluators,
  },
  {
    name: "coherence",
    scope: "site",
    ids: ["coherence.same-component", "coherence.variants"],
    thresholdIds: ["coherence.variants"],
    run: (pages, ctx) => measureCoherence(pages, ctx),
    evaluators: coherenceEvaluators,
  },
  {
    // Reads every screen at rest with the content reader (as coherence does) and never changes it.
    name: "terms",
    scope: "site",
    ids: ["terms.same-target", "terms.spelling"],
    thresholdIds: [],
    run: (pages, ctx) => measureTerms(pages, ctx),
    evaluators: termsEvaluators,
  },
  {
    name: "symbol",
    scope: "asset",
    kind: "symbol",
    ids: ["symbol.silhouette", "symbol.detail", "symbol.stroke", "symbol.contrast"],
    thresholdIds: ["symbol.silhouette", "symbol.detail", "symbol.stroke", "symbol.contrast"],
    run: (asset, ctx) => measureSymbol(asset, ctx),
    evaluators: symbolEvaluators,
  },
  {
    name: "piece",
    scope: "asset",
    kind: "piece",
    ids: ["piece.fit", "piece.palette", "piece.fonts", "piece.symbol"],
    thresholdIds: [],
    run: (asset, ctx) => measurePiece(asset, ctx),
    finish: (asset, ctx) => finishPiece(asset, ctx),
    evaluators: pieceEvaluators,
  },
];

export function needsThreshold(id, measurers = MEASURERS) {
  const m = measurers.find((x) => x.ids.includes(id));
  if (!m || !Array.isArray(m.thresholdIds)) return true;
  return m.thresholdIds.includes(id);
}

export const measureIds = () => MEASURERS.flatMap((m) => m.ids);

// The measurers the rules use, with the ones they need (needs: names of other measurers whose reports their
// evaluators also read).
export function measurersFor(rules, measurers = MEASURERS) {
  const used = new Set(rules.map((r) => r.measure).filter(Boolean));
  const direct = measurers.filter((m) => m.ids.some((id) => used.has(id)));
  const needed = new Set(direct.flatMap((m) => m.needs ?? []));
  return measurers.filter((m) => direct.includes(m) || needed.has(m.name));
}

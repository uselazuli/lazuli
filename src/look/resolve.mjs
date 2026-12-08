// The look resolved into tokens: the Brand color and font tokens first (with the ground applied to the ink and
// the paper), then the tokens of each axis in axis order. A preset that pins numbers (Classic) wins on each axis
// that keeps its value.
import { AddInputError } from "../commands/add-error.mjs";
import { AXES, kitLook } from "./load.mjs";
import { evalColor, ratio } from "./color-mix.mjs";

const COLOR_TOKENS = ["--lz-ink", "--lz-paper", "--lz-action", "--lz-action-ink", "--lz-accent"];
const DARK_LINES = ['"- Color: ink dark #ECEBE6"', '"- Color: paper dark #111318"', '"- Color: action dark #8FA3F0"'];

const colorsOf = (set) => Object.fromEntries(COLOR_TOKENS.filter((k) => set[k] !== undefined).map((k) => [k, set[k]]));

// The color tokens of each mode under a ground: { light, dark }, dark null when the Brand has no dark pair.
// ground dark with no dark pair stops add with the three lines to write; who says what asked for it.
export function groundColors(theme, ground, data = kitLook(), who = "## Look sets ground: dark") {
  if (ground === "dark" && !theme.dark) {
    const lines = `${DARK_LINES[0]}, ${DARK_LINES[1]} and ${DARK_LINES[2]}`;
    const names = theme.darkNames ?? [];
    throw new AddInputError([
      names.length > 0
        ? `${who}, but ## Brand has dark colors (${names.join(", ")}) and none of them is read for ink, paper or action. Name them "<role> dark", map them with --map "ink dark=<name>", or add the lines ${lines}.`
        : `${who}, but ## Brand has no dark colors. Add the lines ${lines}.`,
    ]);
  }
  const surfaces = data.axes.ground[ground];
  const mode = (set, scheme) => {
    if (!set) return null;
    const out = colorsOf(set);
    if (ground === "tinted") {
      const amount = data.mixes.tinted["paper-toward-action"];
      out["--lz-paper"] = `color-mix(in oklab, ${set["--lz-paper"]} ${100 - amount}%, ${set["--lz-action"]})`;
    } else if (ground === "contrast") {
      const keep = 100 - data.mixes.contrast.apart;
      const [inkTo, paperTo] = scheme === "light" ? ["black", "white"] : ["white", "black"];
      out["--lz-ink"] = `color-mix(in oklab, ${set["--lz-ink"]} ${keep}%, ${inkTo})`;
      out["--lz-paper"] = `color-mix(in oklab, ${set["--lz-paper"]} ${keep}%, ${paperTo})`;
    }
    return { ...out, ...surfaces };
  };
  return { light: mode(theme.light, "light"), dark: mode(theme.dark, "dark") };
}

// A piece on its own ground (add --ground, or a variant's ground:): the colors and surfaces it carries in each mode
// of the page, { light, dark }. light and dark name a pair and keep it in every mode; tinted and contrast treat the
// pair the page shows, as the ground of ## Look does.
export function pieceGround(theme, ground, data = kitLook(), who) {
  const g = groundColors(theme, ground, data, who);
  if (ground === "dark") return { light: g.dark, dark: g.dark };
  if (ground === "light") return { light: g.light, dark: g.light };
  return g;
}

// The look tokens computed from the colors or the surfaces (a line mixed from the ink, say), each with its value:
// a custom property is computed where it is declared, so a piece on its own ground declares them again.
export function mixedFromColors(tokens) {
  const from = new Set([...COLOR_TOKENS, "--lz-surface-1", "--lz-surface-2", "--lz-surface-3"]);
  const out = {};
  for (let grew = true; grew; ) {
    grew = false;
    for (const [k, v] of Object.entries(tokens)) {
      if (from.has(k)) continue;
      if ([...v.matchAll(/var\((--lz-[a-z0-9-]+)/g)].some((m) => from.has(m[1]))) {
        from.add(k);
        out[k] = v;
        grew = true;
      }
    }
  }
  return Object.fromEntries(Object.keys(tokens).filter((k) => k in out).map((k) => [k, out[k]]));
}

// The text pairs RV2 reads on a ground, each with its ratio: ink on the paper and on each surface, and the
// action text on the action color.
export function contrastPairs(colors) {
  const c = (name) => evalColor(colors[name], colors);
  return [
    ["ink on paper", "--lz-ink", "--lz-paper"],
    ["ink on surface-1", "--lz-ink", "--lz-surface-1"],
    ["ink on surface-2", "--lz-ink", "--lz-surface-2"],
    ["ink on surface-3", "--lz-ink", "--lz-surface-3"],
    ["action-ink on action", "--lz-action-ink", "--lz-action"],
  ].map(([pair, fg, bg]) => ({ pair, ratio: ratio(c(fg), c(bg)) }));
}

// What a type value needs from the fonts, and how a Brand font name shows it. A generic family anywhere in the
// Font line's family list (sans-serif, ui-sans-serif, system-ui, ui-rounded, serif, ui-serif, monospace,
// ui-monospace, cursive, fantasy) or a well-known name or word in it is the evidence. "display" says which role is
// judged: the headline font when the Brand names one, else any Font. A code font sets no type value: it is read for
// code alone.
const SERIF = /(?<!sans[- ])\bserif\b|\b(lora|georgia|times|garamond|baskerville|caslon|playfair|merriweather|fraunces|newsreader|bodoni|didot|crimson|spectral|cormorant|literata|charter|cambria)\b/i;
const SANS_NAME = /\bsans([- ]serif)?\b|\bui-rounded\b|\bgrotes(k|que)\b|\b(inter|geist|helvetica|arial|roboto|manrope|satoshi|poppins|montserrat|lato|segoe|system-ui|verdana|tahoma|figtree|outfit|urbanist|jost|archivo|barlow|rubik|karla|nunito|raleway|ubuntu|avenir|futura|gotham|sora|lexend|onest|switzer)\b/i;
const MONO = /\bmono(space)?\b|mono\b|\bcode\b|courier|consolas|menlo/i;
// A monospace face named after its sans family (Roboto Mono, Geist Mono) is monospace, not sans, unless its Font line
// says sans-serif.
const SANS = { test: (name) => /\bsans([- ]serif)?\b/i.test(name) || (SANS_NAME.test(name) && !MONO.test(name)) };
const DISPLAY = /\b(display|cursive|fantasy)\b|\b(bodoni|didot|playfair|fraunces|abril|dm serif|instrument serif|bebas|oswald|anton)\b/i;
const CARRY = {
  grotesk: { word: "sans-serif", display: true, test: SANS },
  humanist: { word: "sans-serif", display: true, test: SANS },
  serif: { word: "serif", display: true, test: SERIF },
  mono: { word: "monospace", test: MONO },
  condensed: { word: "condensed", test: /condensed|compressed|narrow|\b(oswald|bebas)\b/i },
  contrast: { word: "serif or display", display: true, test: new RegExp(SERIF.source + "|" + DISPLAY.source, "i") },
};

// Whether the Brand fonts can carry a type value: grotesk and humanist need a sans-serif face, serif a serif,
// mono a monospace, condensed a condensed width, contrast a serif or display face.
export function carriesType(brand, type) {
  const carry = CARRY[type];
  if (!carry) return true;
  return judgedFonts(brand, carry).some((f) => carry.test.test(f.name));
}

// The fonts a type value is judged on: the display font for a headline value when the Brand names one, else every
// Font but the code font.
function judgedFonts(brand, carry) {
  const fonts = (brand?.fonts ?? []).filter((f) => f.role !== "code");
  const head = carry.display ? fonts.filter((f) => f.role === "display") : [];
  return head.length > 0 ? head : fonts;
}

// resolveLook(look, { brand, theme, problems }) -> { tokens, dark, light, notes }. tokens is the set the page opens in; dark
// the colors of the dark mode (null when there is none, or when the page opens dark); light, only under ground
// dark, the colors a light toggle pins.
export function resolveLook(look, { brand, theme, problems = [], data = kitLook() }) {
  const notes = [];
  const classic = data.presets.Classic;
  const axes = {};
  for (const axis of AXES) {
    axes[axis] = look?.axes?.[axis];
    if (axes[axis] === undefined) {
      axes[axis] = classic[axis];
      // A line that names an unknown value is already a Look: problem; the note then says the line was not used.
      const refused = problems.some((p) => p.startsWith("Look: ") && p.includes(` names ${axis} value `));
      notes.push(
        refused
          ? `## Look: the ${axis} line names no ${axis} value, so it takes the Classic value ${classic[axis]}.`
          : `## Look has no line for ${axis}, so it takes the Classic value ${classic[axis]}.`,
      );
    }
  }
  const pinned = look?.preset ? (data.presetTokens[look.preset] ?? {}) : {};
  const keeps = (axis) => Boolean(look?.preset) && data.presets[look.preset]?.[axis] === axes[axis];

  let depth = axes.depth;
  if (depth === "glass" && axes.texture === "plain") {
    depth = "layered";
    notes.push("depth glass needs something behind it; texture is plain, so it renders as layered.");
  }
  const carry = CARRY[axes.type];
  if (carry && !(look?.preset === "Classic" && keeps("type")) && !carriesType(brand, axes.type)) {
    // The note names the display font when it alone was judged.
    const byDisplay = carry.display && judgedFonts(brand, carry).every((f) => f.role === "display");
    notes.push(`type ${axes.type} changes how type is used; ${byDisplay ? "the Brand display font is" : "the Brand fonts are"} not ${carry.word}.`);
  }

  const ground = groundColors(theme, axes.ground, data);
  const opensDark = axes.ground === "dark";
  const tokens = { ...theme.light };
  for (const k of COLOR_TOKENS) delete tokens[k];
  const base = opensDark ? ground.dark : ground.light;
  const colorFirst = { ...colorsOf(base), ...tokens };
  for (const axis of AXES) {
    const value = axis === "depth" ? depth : axes[axis];
    Object.assign(colorFirst, data.axes[axis][value], keeps(axis) ? pinned[axis] : {});
  }
  // The dark block carries the colors only: the look tokens hold for both modes.
  const dark = !opensDark && ground.dark ? colorsOf(ground.dark) : null;
  return { tokens: colorFirst, dark, ...(opensDark ? { light: colorsOf(ground.light) } : {}), notes };
}

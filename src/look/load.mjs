// Reads the look data: the seven axes with the token values of each value (components/look/axes.yaml) and the
// presets (components/look/presets.yaml). Synchronous, so the LAZULI.md parser can name the allowed values.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { drawTexture } from "./texture.mjs";

export const KIT_LOOK_DIR = fileURLToPath(new URL("../../components/look", import.meta.url));
export const AXES = ["shape", "depth", "type", "density", "motion", "texture", "ground"];

const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function readYaml(file, problems) {
  try {
    return YAML.parse(readFileSync(file, "utf8")) ?? {};
  } catch (err) {
    problems.push(`${file}: ${err.message}`);
    return {};
  }
}

// { axes, sources, presets, presetTokens, mixes, problems }: axes[axis][value][token] is the CSS value as a string,
// sources[axis][value][token] the source of a measured number, presets[name][axis] a value, presetTokens[name]
// [axis][token] the numbers a preset pins on an axis it keeps, mixes[ground] the amounts of a mixed ground.
export function loadLook({ dir = KIT_LOOK_DIR } = {}) {
  const problems = [];
  const rawAxes = readYaml(join(dir, "axes.yaml"), problems);
  const rawPresets = readYaml(join(dir, "presets.yaml"), problems);
  const axes = {};
  const sources = {};
  const mixes = {};
  for (const axis of AXES) {
    axes[axis] = {};
    sources[axis] = {};
    if (!isMap(rawAxes[axis])) {
      problems.push(`axes.yaml: no axis ${axis}`);
      continue;
    }
    for (const [value, tokens] of Object.entries(rawAxes[axis])) {
      axes[axis][value] = {};
      sources[axis][value] = {};
      for (const [token, raw] of Object.entries(tokens ?? {})) {
        if (token === "mix") {
          const { source, ...amounts } = raw ?? {};
          if (!source) problems.push(`axes.yaml: ${axis} ${value} mix has no source`);
          mixes[value] = amounts;
        } else if (isMap(raw) && "drawn" in raw) {
          const drawn = drawTexture(raw.drawn);
          if (drawn === undefined) problems.push(`axes.yaml: ${axis} ${value} ${token} names the texture ${raw.drawn}, which the kit does not draw`);
          axes[axis][value][token] = drawn ?? "none";
        } else if (isMap(raw)) {
          if (!raw.source) problems.push(`axes.yaml: ${axis} ${value} ${token} has no source`);
          axes[axis][value][token] = String(raw.value);
          sources[axis][value][token] = raw.source;
        } else {
          axes[axis][value][token] = String(raw);
        }
      }
    }
  }
  for (const axis of Object.keys(rawAxes)) if (!AXES.includes(axis)) problems.push(`axes.yaml: unknown axis ${axis}`);

  const presets = {};
  const presetTokens = {};
  for (const [name, raw] of Object.entries(rawPresets)) {
    const { tokens, ...values } = raw ?? {};
    presets[name] = {};
    for (const axis of AXES) {
      if (axes[axis][values[axis]] === undefined) problems.push(`presets.yaml: ${name} names ${axis} value ${values[axis]}, which axes.yaml does not hold`);
      presets[name][axis] = values[axis];
    }
    if (tokens) presetTokens[name] = tokens;
  }
  return { axes, sources, presets, presetTokens, mixes, problems };
}

let kit = null;
// The kit's own look data, read once.
export function kitLook() {
  kit ??= loadLook();
  return kit;
}

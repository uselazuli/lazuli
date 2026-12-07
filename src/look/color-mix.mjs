// CSS color-mix() in oklab, worked out in Node, so the token writer and its tests can read the contrast of a
// mixed ground before any page renders. Colors are #rrggbb, black or white, var(--lz-*) read from a map, or a
// color-mix(in oklab, A p%, B) of those, nested as deep as needed.
import { readFileSync } from "node:fs";
import vm from "node:vm";

// WCAG 2 luminance and contrast ratio, the same library the page measurers use.
const contrastLib = vm.runInThisContext(readFileSync(new URL("../measure/in-page/contrast.js", import.meta.url), "utf8"));

const NAMED = { black: "#000000", white: "#ffffff" };

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function hexToOklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToHex([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, toGamma(c))) * 255).toString(16).padStart(2, "0")).join("")}`;
}

// a at pa percent, b at the rest, in oklab: color-mix(in oklab, a pa%, b).
export function mix(a, b, pa) {
  const [x, y] = [hexToOklab(a), hexToOklab(b)];
  const t = pa / 100;
  return oklabToHex(x.map((v, i) => v * t + y[i] * (1 - t)));
}

// Splits the arguments of a function at its top-level commas.
function args(inner) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "(") depth++;
    else if (inner[i] === ")") depth--;
    else if (inner[i] === "," && depth === 0) {
      out.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(inner.slice(start).trim());
  return out;
}

// The #rrggbb a color string resolves to; vars maps --lz-* names to color strings.
export function evalColor(text, vars = {}) {
  const s = String(text).trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (NAMED[s.toLowerCase()]) return NAMED[s.toLowerCase()];
  const v = /^var\(\s*(--lz-[a-z0-9-]+)\s*\)$/i.exec(s);
  if (v) {
    if (vars[v[1]] === undefined) throw new Error(`${v[1]} has no value`);
    return evalColor(vars[v[1]], vars);
  }
  const m = /^color-mix\(\s*in oklab\s*,([\s\S]*)\)$/i.exec(s);
  if (!m) throw new Error(`not a color the kit can mix: ${s}`);
  const [first, second] = args(m[1]);
  const pct = (part) => /^([\s\S]*?)\s+(\d+(?:\.\d+)?)%$/.exec(part);
  const withFirst = pct(first);
  const withSecond = pct(second);
  const a = withFirst ? withFirst[1] : first;
  const b = withSecond ? withSecond[1] : second;
  const pa = withFirst ? Number(withFirst[2]) : withSecond ? 100 - Number(withSecond[2]) : 50;
  return mix(evalColor(a, vars), evalColor(b, vars), pa);
}

// The WCAG 2 contrast ratio of two #rrggbb colors.
export function ratio(a, b) {
  const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
  return contrastLib.ratio(rgb(a), rgb(b));
}

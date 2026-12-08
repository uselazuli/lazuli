// The color library of the chart measure in Node: the same in-page/cvd.js the analysis page runs, loaded once
// with vm, so the evaluators' distances and the review sheet come from one model.
import { readFileSync } from "node:fs";
import vm from "node:vm";

export const cvdSource = readFileSync(new URL("./in-page/cvd.js", import.meta.url), "utf8");
export const cvd = vm.runInNewContext(cvdSource);

const rgbOf = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });

// Every pair of colors once, in color order, with the Delta E in each view. Raw values: the evaluator compares
// them to minDeltaE and rounds only for display.
export function distances(colors) {
  const rgb = colors.map(rgbOf);
  const out = [];
  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      const pair = { a: colors[i], b: colors[j] };
      for (const view of cvd.VIEWS) pair[view] = cvd.deltaE(cvd.simulate(rgb[i], view), cvd.simulate(rgb[j], view));
      out.push(pair);
    }
  }
  return out;
}

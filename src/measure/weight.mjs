import fs from "node:fs/promises";

let script;
let composition;
// Where the composition library leaves its pinned test for weight.js.
const PINNED_KEY = "__lazuliPinned";

// Visual weight by blur test (hypothesis H9): blur the first viewport, then score
// each candidate by how much it stands out from the ring around it.
export async function measureWeight(page, opts = {}) {
  const n = Number(opts.blurPx ?? 20);
  const blurPx = Number.isFinite(n) ? Math.min(100, Math.max(1, n)) : 20;
  script ??= await fs.readFile(new URL("./in-page/weight.js", import.meta.url), "utf8");
  composition ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  await page.evaluate(`(${composition})(${JSON.stringify({ read: "pinned", stashKey: PINNED_KEY })})`);
  // Weight is about what is seen first, so only the first viewport is captured.
  const buf = await page.screenshot({ type: "png" });
  const dataUrl = `data:image/png;base64,${buf.toString("base64")}`;
  const { order, primary, primaryReason } = await page.evaluate(
    `(${script})(${JSON.stringify(dataUrl)}, ${JSON.stringify(blurPx)}, ${JSON.stringify(PINNED_KEY)})`,
  );
  return { blurPx, order, primary, primaryReason };
}

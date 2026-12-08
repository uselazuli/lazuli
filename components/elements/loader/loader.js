// The loader moves only while this script runs it: it sets data-moving on the root, which starts the CSS cycle, and
// takes it off on a whole cycle at or before LIMIT, where the figure is back in its resting pose. A loader shown
// again (its hidden attribute removed), or whose words change (a new step of the wait), runs again; a hidden one rests. Under reduced motion or the still motion look
// it never moves. With no script the loader stands in its resting pose, which is complete on its own.
{
  // The longest a loader moves, in ms: a design choice (our claim), under the five seconds after which WCAG 2.2.2
  // asks moving content for a pause control.
  const LIMIT = 4800;
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  for (const root of document.querySelectorAll('[data-element="loader"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    let timer = 0;
    const rest = () => {
      clearTimeout(timer);
      root.removeAttribute("data-moving");
    };
    const run = () => {
      rest();
      if (root.hidden || still()) return;
      root.setAttribute("data-moving", "");
      // The cycle of the CSS animation (it follows the look's durations); stop on the last whole one within LIMIT.
      const cycle = Math.max(0, ...root.getAnimations({ subtree: true }).map((a) => a.effect.getComputedTiming().duration).filter(Number.isFinite));
      const whole = cycle > 0 ? Math.floor(LIMIT / cycle) : 0;
      timer = setTimeout(rest, whole > 0 ? whole * cycle : LIMIT);
    };
    new MutationObserver(run).observe(root, { attributeFilter: ["hidden"] });
    const label = root.querySelector('[data-part="label"]');
    if (label) new MutationObserver(run).observe(label, { childList: true, characterData: true, subtree: true });
    run();
  }
}

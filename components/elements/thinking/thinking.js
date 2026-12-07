// The thinking line moves only while this script runs it: it sets data-moving on the root, which starts the CSS cycle
// of the draft lines, and takes it off on a whole cycle at or before LIMIT, where the lines are back in their resting
// pose. A line shown again (its hidden attribute removed) runs again. Reduced motion or the still motion look, at load
// or turned on later, stops it at once. The words are written once and never changed, so the status is not announced
// again. With no script the lines stand in their resting pose, which is complete on its own.
{
  // The longest the lines move, in ms: a design choice (our claim), under the five seconds after which WCAG 2.2.2 asks
  // moving content for a pause control.
  const LIMIT = 4800;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || reduced.matches);
  const stops = [];
  for (const root of document.querySelectorAll('[data-element="thinking"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    let timer = 0;
    const rest = () => {
      clearTimeout(timer);
      root.removeAttribute("data-moving");
      for (const a of root.getAnimations({ subtree: true })) a.cancel();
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
    stops.push(rest);
    run();
  }
  // Asked for after load: stop every line now.
  const stopAll = () => {
    if (still()) for (const rest of stops) rest();
  };
  reduced.addEventListener("change", stopAll);
  new MutationObserver(stopAll).observe(document.documentElement, { attributeFilter: ["data-lz-motion"] });
}

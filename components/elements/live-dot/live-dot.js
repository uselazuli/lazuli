// The live dot beats only while this script runs it: when the dot is live (data-state="live", not hidden) it sets
// data-moving on the root, which starts the CSS beat, and takes it off on a whole cycle at or before LIMIT, where the
// halo is gone. Turning live again (data-state set back to "live", or the hidden attribute removed) beats again, and
// so do new words while it is live (a new reading); any other state stops it at once. Under reduced motion or the still motion look it never beats. With no script the dot
// stands, its shape and its words saying the state.
{
  // The longest the dot beats, in ms: a design choice (our claim), under the five seconds after which WCAG 2.2.2
  // asks moving content for a pause control.
  const LIMIT = 4800;
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  for (const root of document.querySelectorAll('[data-element="live-dot"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    let timer = 0;
    let was = null;
    const rest = () => {
      clearTimeout(timer);
      root.removeAttribute("data-moving");
    };
    const run = () => {
      const live = root.getAttribute("data-state") === "live" && !root.hidden;
      // Only a change into live starts a beat; a write that leaves it live keeps the beat (or the rest) it had.
      if (live && was) return;
      was = live;
      rest();
      if (!live || still()) return;
      root.setAttribute("data-moving", "");
      // The cycle of the CSS beat (it follows the look's durations); stop on the last whole one within LIMIT.
      const cycle = Math.max(0, ...root.getAnimations({ subtree: true }).map((a) => a.effect.getComputedTiming().duration).filter(Number.isFinite));
      const whole = cycle > 0 ? Math.floor(LIMIT / cycle) : 0;
      timer = setTimeout(rest, whole > 0 ? whole * cycle : LIMIT);
    };
    new MutationObserver(run).observe(root, { attributeFilter: ["data-state", "hidden"] });
    const label = root.querySelector('[data-part="label"]');
    const again = () => {
      was = false;
      run();
    };
    if (label) new MutationObserver(again).observe(label, { childList: true, characterData: true, subtree: true });
    run();
  }
}

// The number field's keys step the native number input (stepDown, stepUp) within its min and max and fire input and
// change as typing would; Home and End on the input jump to min and max (the arrows step natively). The key at a
// bound is disabled, and both are when the input is. Each step nudges the figure a quarter line the way it moved,
// for --lz-dur-1 with --lz-ease-out; under reduced motion and on the still look nothing moves.
{
  const still = () =>
    window.lazuliMotion
      ? window.lazuliMotion.prefersStill()
      : document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1) : 0;
  };
  for (const root of document.querySelectorAll('[data-element="number-field"]')) {
    const input = root.querySelector('input[data-part="input"]');
    const down = root.querySelector('[data-part="step"][data-step="down"]');
    const up = root.querySelector('[data-part="step"][data-step="up"]');
    if (root.hasAttribute("data-lz-ready") || !input) continue;
    root.setAttribute("data-lz-ready", "");
    const bound = (name) => (input.getAttribute(name) === null || input.getAttribute(name) === "" ? null : Number(input.getAttribute(name)));
    const sync = () => {
      const value = input.valueAsNumber;
      const min = bound("min");
      const max = bound("max");
      if (down) down.disabled = input.disabled || input.readOnly || (min !== null && value <= min);
      if (up) up.disabled = input.disabled || input.readOnly || (max !== null && value >= max);
    };
    const nudge = (dir) => {
      const duration = ms(input, "--lz-dur-1");
      if (still() || duration === 0 || !input.animate) return;
      try {
        input.animate({ translate: [`0 ${dir * -0.25}em`, "0 0"], opacity: [0.4, 1] }, { duration, easing: getComputedStyle(input).getPropertyValue("--lz-ease-out").trim() || "ease-out" });
      } catch {}
    };
    const set = (next, dir) => {
      if (String(next) === input.value) return;
      input.value = String(next);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      nudge(dir);
      sync();
    };
    const step = (dir) => {
      if (input.disabled || input.readOnly) return;
      const before = input.value;
      try {
        if (input.value === "") input.value = String(bound(dir > 0 ? "min" : "max") ?? 0);
        else if (dir > 0) input.stepUp();
        else input.stepDown();
      } catch {
        return;
      }
      const next = input.value;
      input.value = before;
      set(next, dir);
    };
    down?.addEventListener("click", () => step(-1));
    up?.addEventListener("click", () => step(1));
    input.addEventListener("keydown", (e) => {
      const to = e.key === "Home" ? bound("min") : e.key === "End" ? bound("max") : null;
      if (to === null) return;
      e.preventDefault();
      set(to, e.key === "End" ? 1 : -1);
    });
    input.addEventListener("input", sync);
    sync();
  }
}

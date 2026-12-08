// The sheen: one glint runs along the rule under the words the first time they are in view (in the first view too, a
// frame after the page shows them whole): data-state "playing", then "played". The glint is two background layers of
// the root moved once from beyond the start edge to beyond the end edge, so it adds nothing to the page and the words
// never change. Under reduced motion, on the still look, with no IntersectionObserver or no animation support nothing
// runs and only the rule stands; reduced motion asked for while it runs ends it at once.
{
  const REDUCE = "(prefers-reduced-motion: reduce)";
  const still = () => window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia(REDUCE).matches);
  // A duration token in ms, 0 when missing.
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? Math.max(0, parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1)) : 0;
  };
  // The two glint layers at x (a background position percentage), the rule layer where it rests.
  const at = (x) => `${x}% 0, ${x}% 100%, 0 100%`;
  const pass = (root) => {
    const duration = ms(root, "--lz-dur-3");
    if (still() || !duration) return;
    const rtl = getComputedStyle(root).direction === "rtl";
    const [from, to] = rtl ? [170, -70] : [-70, 170];
    const easing = getComputedStyle(root).getPropertyValue("--lz-ease-in-out").trim() || "ease-in-out";
    let run = null;
    for (const e of [easing, "ease-in-out"]) {
      try {
        run = root.animate({ backgroundPosition: [at(from), at(to)] }, { duration, easing: e });
        break;
      } catch {}
    }
    if (!run) return;
    root.setAttribute("data-state", "playing");
    const end = () => root.setAttribute("data-state", "played");
    run.finished.then(end, end);
    matchMedia(REDUCE).addEventListener("change", (e) => e.matches && run.cancel(), { once: true });
  };
  for (const root of document.querySelectorAll('[data-element="sheen"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    if (still() || !("IntersectionObserver" in window) || !("animate" in root)) continue;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      requestAnimationFrame(() => pass(root));
    });
    io.observe(root);
  }
}

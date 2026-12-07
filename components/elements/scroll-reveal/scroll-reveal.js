// The scroll reveal: items below the first view wait (data-waiting, set only once they are watched for) and enter as
// they come into view, the ones arriving together a --lz-stagger apart (the runtime's stagger, kept within the
// entrance cap): the rule over each draws from the start edge while the item rises a short way and comes in, along
// --lz-dur-3 and --lz-ease-out. An item in the first view when the page opens never waits or moves. The root reads
// data-state="waiting" while any item waits and "shown" once all have entered. An item the page jumped past (it is
// above the view when first seen, as after a link or the End key) is shown at once, with no entrance: the watch
// reaches far above the view, so such an item is reported. Under reduced motion, on the still look and with no
// IntersectionObserver or animation support nothing waits; reduced motion asked for later shows every item at once
// and ends any entrance under way; print shows every item (CSS).
{
  const REDUCE = "(prefers-reduced-motion: reduce)";
  const still = () => window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia(REDUCE).matches);
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? Math.max(0, parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1)) : 0;
  };
  const play = (el, frames, opts) => {
    for (const easing of [opts.easing, "ease-out"]) {
      try {
        return el.animate(frames, { ...opts, easing: easing || "ease-out" });
      } catch {}
    }
    return null;
  };

  for (const root of document.querySelectorAll('[data-element="scroll-reveal"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    if (still() || !("IntersectionObserver" in window) || !("animate" in root)) continue;
    const items = [...root.querySelectorAll(':scope > [data-part="item"]')].filter((item) => item.getBoundingClientRect().top >= innerHeight);
    if (items.length === 0) continue;
    const settle = () => {
      if (!root.querySelector(":scope > [data-waiting]")) root.setAttribute("data-state", "shown");
    };
    const io = new IntersectionObserver((entries) => {
      const seen = entries.filter((e) => e.isIntersecting);
      for (const e of seen) {
        if (e.boundingClientRect.bottom >= 0) continue;
        io.unobserve(e.target);
        e.target.removeAttribute("data-waiting");
      }
      const arriving = seen.filter((e) => e.boundingClientRect.bottom >= 0).map((e) => e.target);
      arriving.sort((a, b) => items.indexOf(a) - items.indexOf(b));
      const duration = ms(root, "--lz-dur-3");
      const easing = getComputedStyle(root).getPropertyValue("--lz-ease-out").trim();
      const rise = `translateY(${getComputedStyle(root).getPropertyValue("--lz-space").trim() || "1rem"})`;
      arriving.forEach((item, i) => {
        io.unobserve(item);
        const delay = window.lazuliMotion?.stagger?.(i, arriving.length, root) ?? i * ms(root, "--lz-stagger");
        item.removeAttribute("data-waiting");
        if (!still() && duration) {
          play(item, { opacity: [0, 1], transform: [rise, "none"] }, { duration, delay, easing, fill: "backwards" });
          // The rule draws to its rest value (no transform), an entrance of its own beside the rise of the words.
          play(item, { transform: ["scaleX(0)", "none"] }, { duration, delay, easing, fill: "backwards", pseudoElement: "::before" });
        }
      });
      settle();
    }, { rootMargin: "100000px 0px 0px 0px" /* (our claim): a script constant, far enough above the view to report every jumped item */ });
    for (const item of items) io.observe(item);
    for (const item of items) item.setAttribute("data-waiting", "");
    root.setAttribute("data-state", "waiting");
    const show = () => {
      for (const item of items) item.removeAttribute("data-waiting");
      for (const a of root.getAnimations({ subtree: true })) {
        // An animation with no end (a looping pulse or spinner in the content) cannot be finished: it keeps its own rule.
        if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
      }
      io.disconnect();
      settle();
    };
    matchMedia(REDUCE).addEventListener("change", (e) => e.matches && show(), { once: true });
  }
}

// The number ticker counts with the runtime's ticker. The figure in the markup is the final one, so the first frame,
// a page with no script, reduced motion and print all read it. It counts in two cases: the first time it comes into
// view from below (from data-from on the root, 0 when absent), and whenever a script sets data-value on the root (from
// where it stands to the new figure). A figure already in view when the page opens does not count, so the page opens
// still. While it counts the root has data-state="counting"; the runtime keeps the final figure in one hidden-but-read
// copy and the rolling digits out of the accessibility tree, so assistive technology reads the figure once. Under
// reduced motion or the still look a new data-value is written at once.
{
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  for (const root of document.querySelectorAll('[data-element="number-ticker"]')) {
    const value = root.querySelector(':scope > [data-part="value"]');
    if (root.hasAttribute("data-lz-ready") || !value) continue;
    root.setAttribute("data-lz-ready", "");
    let target = value.textContent.trim();
    let runs = 0;
    const count = async (to, from) => {
      target = to;
      const ticker = window.lazuliMotion?.ticker;
      if (!ticker || still()) {
        value.textContent = to;
        return;
      }
      if (from !== undefined) value.dataset.lzTicker = from;
      const run = ++runs;
      root.setAttribute("data-state", "counting");
      try {
        await ticker(value, to);
      } finally {
        if (run === runs) root.removeAttribute("data-state");
      }
    };
    new MutationObserver(() => {
      const to = root.getAttribute("data-value")?.trim();
      if (to && to !== target) count(to);
    }).observe(root, { attributeFilter: ["data-value"] });
    // In print the figure reads whole even mid-count.
    addEventListener("beforeprint", () => {
      if (root.getAttribute("data-state") === "counting") {
        runs++;
        root.removeAttribute("data-state");
        value.textContent = target;
      }
    });
    if (still() || !("IntersectionObserver" in window) || root.getBoundingClientRect().top < innerHeight) continue;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      count(target, root.getAttribute("data-from") ?? "0");
    });
    io.observe(root);
  }
}

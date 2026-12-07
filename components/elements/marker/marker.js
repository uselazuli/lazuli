// The marker draws itself once, the first time it comes into view from below: only a marker below the view is set to
// data-state="waiting" (not drawn), and only once it is watched for; on view it turns "drawn" and the CSS draws the
// stroke. A marker in view when the page opens, a page with no script, reduced motion and the still look all show it
// drawn. Print draws it too (CSS).
{
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  for (const root of document.querySelectorAll('[data-element="marker"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    if (still() || !("IntersectionObserver" in window) || root.getBoundingClientRect().top < innerHeight) continue;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      root.setAttribute("data-state", "drawn");
    });
    io.observe(root);
    root.setAttribute("data-state", "waiting");
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => e.matches && root.setAttribute("data-state", "drawn"));
  }
}

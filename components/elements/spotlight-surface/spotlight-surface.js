// The spotlight surface: lazuliMotion.pointer writes --lz-px and --lz-py on the surface while a fine pointer moves over
// it (it is off on touch, on coarse pointers and under reduced motion), and the surface reads data-state="lit" then;
// otherwise, and when the pointer leaves, it reads "still" and the lamp glides back to its corner (CSS). With no
// runtime the lamp simply stays parked.
{
  const REDUCE = "(prefers-reduced-motion: reduce)";
  const FINE = "(hover: hover) and (pointer: fine)";
  const still = () => window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia(REDUCE).matches);
  for (const root of document.querySelectorAll('[data-element="spotlight-surface"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    root.setAttribute("data-state", "still");
    if (!window.lazuliMotion?.pointer) continue;
    window.lazuliMotion.pointer(root);
    const lit = (on) => root.setAttribute("data-state", on && matchMedia(FINE).matches && !still() ? "lit" : "still");
    root.addEventListener("pointermove", (e) => e.pointerType !== "touch" && root.getAttribute("data-state") !== "lit" && lit(true));
    root.addEventListener("pointerleave", () => lit(false));
    matchMedia(REDUCE).addEventListener("change", (e) => e.matches && lit(false));
  }
}

// Back to top: taken, the page scrolls to the target of the link smoothly (instantly under reduced motion or the
// still axis), the address takes its fragment as a jump would, and focus moves to the target (which gets
// tabindex="-1" when it cannot take focus), so a keyboard user lands where a sighted user lands. "#top" with no
// element of that id is the top of the document: focus then goes to the first stop of the page. A link to anything
// else is left to the browser.
{
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled], [type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const still = () =>
    typeof window.lazuliMotion?.prefersStill === "function"
      ? window.lazuliMotion.prefersStill()
      : document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const root of document.querySelectorAll('[data-element="back-to-top"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    root.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (root.origin !== location.origin || root.pathname !== location.pathname || root.search !== location.search) return;
      const id = decodeURIComponent(root.hash.slice(1));
      const target = id ? document.getElementById(id) : null;
      if (!target && id.toLowerCase() !== "top") return;
      e.preventDefault();
      const behavior = still() ? "instant" : "smooth";
      if (target) target.scrollIntoView({ behavior, block: "start" });
      else scrollTo({ top: 0, behavior });
      if (location.hash !== root.hash) history.pushState(null, "", root.hash);
      const to = target ?? [...document.querySelectorAll(FOCUSABLE)].find((el) => el.checkVisibility());
      if (!to) return;
      if (to === target && !to.matches(FOCUSABLE)) to.setAttribute("tabindex", "-1");
      to.focus({ preventScroll: true });
    });
  }
}

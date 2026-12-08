// The glow-edge form lights its edge where the pointer is: lazuliMotion.pointer writes --lz-px and --lz-py, which
// the CSS reads. On touch, on coarse pointers and under reduced motion the light stays where the CSS puts it.
// A button with aria-disabled="true" (a busy one carries it with aria-busy) stays in the tab order but does not act:
// its click is stopped before any other listener on it, and a form is not sent.
for (const el of document.querySelectorAll('[data-element="button"]')) {
  if (el.hasAttribute("data-lz-ready")) continue;
  el.setAttribute("data-lz-ready", "");
  el.addEventListener(
    "click",
    (e) => {
      if (el.getAttribute("aria-disabled") !== "true") return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  // With no runtime the light simply stays where the CSS puts it.
  if (el.getAttribute("data-form") === "glow-edge") window.lazuliMotion?.pointer(el);
}

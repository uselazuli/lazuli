// A toggle button (WAI-ARIA button pattern, toggle): a click, Enter or Space flips aria-pressed. The label never
// changes, so the state is read from aria-pressed alone. A disabled one stays as it is.
for (const el of document.querySelectorAll('[data-element="toggle-button"]')) {
  if (el.hasAttribute("data-lz-ready")) continue;
  el.setAttribute("data-lz-ready", "");
  el.addEventListener("click", () => {
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
    el.setAttribute("aria-pressed", el.getAttribute("aria-pressed") === "true" ? "false" : "true");
  });
}

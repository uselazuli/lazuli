// The tip of the icon button shows its name on hover and keyboard focus (WCAG 1.4.13). Escape hides a shown tip
// without moving the pointer or the focus: the button gets data-tip="hidden", which the CSS reads, until the pointer
// leaves it or the focus moves away, so the next hover or focus shows the tip again.
const shown = '[data-element="icon-button"]:is(:hover, :focus-visible):not([data-tip="hidden"])';
for (const el of document.querySelectorAll('[data-element="icon-button"]')) {
  if (el.hasAttribute("data-lz-ready")) continue;
  el.setAttribute("data-lz-ready", "");
  const reset = () => el.removeAttribute("data-tip");
  el.addEventListener("pointerleave", reset);
  el.addEventListener("blur", reset);
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  for (const el of document.querySelectorAll(shown)) el.setAttribute("data-tip", "hidden");
});

// The top banner gets its dismiss button (named by data-close). Dismissed, focus first goes to the next control
// after the banner in the page (else the last one before it), so the Tab order goes on from where the banner was;
// then the banner is marked data-state="closing" and inert, and once its fade ends it is hidden (data-state="closed").
{
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled], [type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const nextFocus = (gone) => {
    const all = [...document.querySelectorAll(FOCUSABLE)].filter((c) => !gone.contains(c) && !c.closest("[inert]") && c.checkVisibility());
    return all.find((c) => gone.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) ?? all.findLast((c) => gone.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_PRECEDING);
  };
  for (const root of document.querySelectorAll('[data-element="top-banner"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    const close = document.createElement("button");
    close.type = "button";
    close.setAttribute("data-part", "close");
    close.setAttribute("aria-label", root.dataset.close || "Dismiss");
    close.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
    root.append(close);
    close.addEventListener("click", () => {
      if (root.getAttribute("data-state") !== "open") return;
      if (root.contains(document.activeElement)) nextFocus(root)?.focus();
      root.setAttribute("data-state", "closing");
      root.inert = true;
      // Hidden once its own fade ends; at once when nothing runs (no duration).
      Promise.allSettled(root.getAnimations().map((a) => a.finished)).then(() => {
        root.hidden = true;
        root.setAttribute("data-state", "closed");
      });
    });
  }
}

// The popover. popovertarget opens and closes it with no script (light dismiss and Escape included); this keeps the
// opener's aria-expanded in step, gives focus back to the opener when the panel closes with focus inside it, and
// places the panel under the opener (above it where there is no room below) where CSS anchor positioning is missing (again on scroll and resize).
{
  const anchored = typeof CSS !== "undefined" && CSS.supports("anchor-name: --a");
  for (const root of document.querySelectorAll('[data-element="popover"]')) {
    const opener = root.querySelector(':scope > [data-part="opener"]');
    const panel = root.querySelector(':scope > [data-part="panel"]');
    if (root.hasAttribute("data-lz-ready") || !opener || !panel || typeof panel.showPopover !== "function") continue;
    root.setAttribute("data-lz-ready", "");
    opener.setAttribute("aria-expanded", "false");
    const place = () => {
      if (anchored || !panel.matches(":popover-open")) return;
      const box = opener.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const left = Math.max(8, Math.min(box.left, document.documentElement.clientWidth - width - 8));
      // Under the opener; above it where below does not fit and above does; else as low as the view allows.
      const below = box.bottom + 6;
      const above = box.top - 6 - height;
      const top = below + height <= innerHeight - 8 ? below : above >= 8 ? above : Math.max(8, innerHeight - height - 8);
      panel.style.margin = "0";
      panel.style.inset = "auto";
      panel.style.top = `${top}px`;
      panel.style.left = `${left}px`;
    };
    panel.addEventListener("beforetoggle", (e) => {
      opener.setAttribute("aria-expanded", String(e.newState === "open"));
      if (e.newState === "closed" && panel.contains(document.activeElement)) opener.focus({ preventScroll: true });
    });
    panel.addEventListener("toggle", place);
    if (!anchored) {
      addEventListener("scroll", place, { passive: true, capture: true });
      addEventListener("resize", place);
    }
  }
}

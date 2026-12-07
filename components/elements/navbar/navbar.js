// The mega-menu form of the navbar: the disclosure navigation pattern over a native popover. With no script the
// button still opens and closes the panel (popovertarget), Escape and a click outside close it. This keeps
// aria-expanded and data-state ("open" or "closed" on the bar) in step with the panel however it opens or closes,
// closes it when focus leaves the button and the panel (Tab past the last link), and gives focus back to the button
// on Escape. A panel that repeats an earlier id gets a new one, so a page can hold several bars. Where CSS anchor
// positioning is missing, the panel is placed under the bar from the script (above it when the room is there, and
// never past the bottom edge) and follows it on scroll and resize.
{
  const anchored = typeof CSS !== "undefined" && CSS.supports("anchor-name: --a");
  let count = 0;
  for (const root of document.querySelectorAll('[data-element="navbar"]')) {
    const trigger = root.querySelector('[data-part="trigger"]');
    const panel = root.querySelector('[data-part="panel"]');
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    if (!trigger || !panel || typeof panel.showPopover !== "function") continue;
    root.setAttribute("data-state", "closed");
    trigger.setAttribute("aria-expanded", String(panel.matches(":popover-open")));
    // A panel keeps its id; only one with no id, or one that repeats the id of an earlier panel, gets a new one.
    if (!panel.id || document.getElementById(panel.id) !== panel) {
      const base = panel.id || "lz-navbar-panel";
      let id;
      do id = `${base}-${++count}`;
      while (document.getElementById(id));
      panel.id = id;
    }
    trigger.setAttribute("popovertarget", panel.id);
    trigger.setAttribute("aria-controls", panel.id);

    // Under the bar, clamped to the room left above the bottom edge; above the bar when there is more room there.
    const place = () => {
      if (anchored || !panel.matches(":popover-open")) return;
      const box = root.getBoundingClientRect();
      const space = getComputedStyle(root).getPropertyValue("--lz-space").trim();
      const gap = space.endsWith("px") ? parseFloat(space) : (parseFloat(space) || 1) * parseFloat(getComputedStyle(document.documentElement).fontSize);
      const below = innerHeight - box.bottom - gap;
      const above = box.top - gap;
      Object.assign(panel.style, { inset: "auto", margin: "0", left: `${box.left}px`, width: `${box.width}px`, maxHeight: "" });
      const up = panel.scrollHeight > below && above > below;
      const room = Math.max(0, up ? above : below);
      panel.style.maxHeight = `${Math.min(room, innerHeight * 0.7)}px`;
      panel.style.top = up ? `${box.top - Math.min(panel.offsetHeight, room)}px` : `${box.bottom}px`;
    };
    addEventListener("scroll", place, { passive: true });
    addEventListener("resize", place);

    panel.addEventListener("beforetoggle", (e) => {
      const open = e.newState === "open";
      trigger.setAttribute("aria-expanded", String(open));
      root.setAttribute("data-state", open ? "open" : "closed");
    });
    panel.addEventListener("toggle", place);

    const inside = (node) => node instanceof Node && (panel.contains(node) || trigger.contains(node));
    // Leaving the button and the panel closes it; moving between them does not.
    for (const part of [trigger, panel]) {
      part.addEventListener("focusout", (e) => {
        if (panel.matches(":popover-open") && e.relatedTarget && !inside(e.relatedTarget)) panel.hidePopover();
      });
    }
    panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        panel.hidePopover();
        trigger.focus();
      }
    });
  }
}

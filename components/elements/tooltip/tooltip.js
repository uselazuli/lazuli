// The tooltip shows on keyboard focus through CSS alone (WCAG 1.4.13: the tip is part of the root, so the pointer can
// move onto it, and it stays while hover or focus does). This script adds the rest.
// - Hover: the tip shows after HOVER_WAIT of the pointer resting on the root (data-hover). The wait is behavior, not
//   motion, so reduced motion and still looks keep it. With no script, CSS :hover shows it after a token wait.
// - Placement: before the tip shows, it is measured (laid out while hidden) and kept on screen: --tip-shift slides it
//   along the line and data-side turns it to the other side of the trigger when its own side has no room.
// - Escape hides a shown tip without moving the pointer or the focus: the root gets data-tip="hidden" until the
//   pointer leaves it or the focus moves out. The key is taken (listened for first, in the capture phase), so a dialog behind does not close as well.
// - A click or tap on the trigger toggles data-tip="shown", so a touch screen has a path too; a press outside the
//   tooltip or the focus leaving it clears that.
{
  const HOVER_WAIT = 300; // ms the pointer rests before the tip shows (our claim)
  const EDGE = 8; // px kept between the tip and the edge of the screen (our claim)

  const place = (root, tip, trigger) => {
    root.style.setProperty("--tip-shift", "0px");
    root.removeAttribute("data-side");
    const t = trigger.getBoundingClientRect();
    const p = tip.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    // Along the line: slide the tip back inside the screen.
    let dx = 0;
    if (p.right > vw - EDGE) dx = vw - EDGE - p.right;
    if (p.left + dx < EDGE) dx = EDGE - p.left;
    const rtl = getComputedStyle(root).direction === "rtl";
    root.style.setProperty("--tip-shift", `${Math.round(rtl ? -dx : dx)}px`);
    // Across: the other side when the own side has no room and the other has more.
    const need = p.height + EDGE * 2;
    const below = vh - t.bottom;
    const above = t.top;
    const own = root.getAttribute("data-form") === "above" ? "above" : "below";
    if (own === "below" && below < need && above > below) root.setAttribute("data-side", "above");
    if (own === "above" && above < need && below > above) root.setAttribute("data-side", "below");
  };

  const roots = [...document.querySelectorAll('[data-element="tooltip"]')].filter((root) => !root.hasAttribute("data-lz-ready"));
  for (const root of roots) {
    const trigger = root.querySelector(':scope > [data-part="trigger"]');
    const tip = root.querySelector(':scope > [data-part="tip"]');
    if (!trigger || !tip) continue;
    root.setAttribute("data-lz-ready", "");
    let wait = 0;
    root.addEventListener("pointerenter", () => {
      place(root, tip, trigger);
      clearTimeout(wait);
      wait = setTimeout(() => root.setAttribute("data-hover", ""), HOVER_WAIT);
    });
    root.addEventListener("pointerleave", () => {
      clearTimeout(wait);
      root.removeAttribute("data-hover");
      if (root.getAttribute("data-tip") === "hidden") root.removeAttribute("data-tip");
    });
    root.addEventListener("focusin", () => place(root, tip, trigger));
    trigger.addEventListener("click", () => {
      if (root.getAttribute("data-tip") !== "shown") place(root, tip, trigger);
      root.setAttribute("data-tip", root.getAttribute("data-tip") === "shown" ? "hidden" : "shown");
    });
    root.addEventListener("focusout", (e) => {
      if (!root.contains(e.relatedTarget)) root.removeAttribute("data-tip");
    });
    document.addEventListener("pointerdown", (e) => {
      if (!root.contains(e.target) && root.getAttribute("data-tip") === "shown") root.removeAttribute("data-tip");
    });
  }
  if (roots.length > 0) {
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      let hid = false;
      for (const root of roots) {
        if (!root.hasAttribute("data-lz-ready")) continue;
        const trigger = root.querySelector(':scope > [data-part="trigger"]');
        const showing = root.getAttribute("data-tip") !== "hidden" && (root.getAttribute("data-tip") === "shown" || root.hasAttribute("data-hover") || trigger?.matches(":focus-visible"));
        if (showing) {
          root.setAttribute("data-tip", "hidden");
          hid = true;
        }
      }
      if (hid) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }
}

// The hover card shows on keyboard focus through CSS alone (WCAG 1.4.13: the card is part of the root, so the pointer
// can move onto it, and it stays while hover or focus does). This script adds the rest.
// - Hover: the card shows after HOVER_WAIT of the pointer resting on the root (data-hover), so a passing pointer does
//   not throw cards around. The wait is behavior, not motion, so reduced motion and still looks keep it. With no
//   script, CSS :hover shows it after a token wait.
// - Placement: before the card shows, it is measured (laid out while hidden) and kept on screen: --card-shift slides
//   it along the line and data-side="above" sets it over the link when there is no room under it.
// - Escape hides a shown card without moving the pointer or the focus: the root gets data-card="hidden" until the
//   pointer leaves it or the focus moves out. The key is taken (listened for first, in the capture phase), so a
//   dialog behind does not close as well.
// The trigger is a link, so a click follows it; the card only adds to what the linked page says.
{
  const HOVER_WAIT = 500; // ms the pointer rests before the card shows (our claim)
  const EDGE = 8; // px kept between the card and the edge of the screen (our claim)

  const place = (root, card, link) => {
    root.style.setProperty("--card-shift", "0px");
    root.removeAttribute("data-side");
    const t = link.getBoundingClientRect();
    const p = card.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let dx = 0;
    if (p.right > vw - EDGE) dx = vw - EDGE - p.right;
    if (p.left + dx < EDGE) dx = EDGE - p.left;
    const rtl = getComputedStyle(root).direction === "rtl";
    root.style.setProperty("--card-shift", `${Math.round(rtl ? -dx : dx)}px`);
    const below = window.innerHeight - t.bottom;
    if (below < p.height + EDGE * 2 && t.top > below) root.setAttribute("data-side", "above");
  };

  const roots = [...document.querySelectorAll('[data-element="hover-card"]')].filter((root) => !root.hasAttribute("data-lz-ready"));
  for (const root of roots) {
    const link = root.querySelector(':scope > [data-part="trigger"]');
    const card = root.querySelector(':scope > [data-part="card"]');
    if (!link || !card) continue;
    root.setAttribute("data-lz-ready", "");
    let wait = 0;
    root.addEventListener("pointerenter", () => {
      place(root, card, link);
      clearTimeout(wait);
      wait = setTimeout(() => root.setAttribute("data-hover", ""), HOVER_WAIT);
    });
    root.addEventListener("pointerleave", () => {
      clearTimeout(wait);
      root.removeAttribute("data-hover");
      root.removeAttribute("data-card");
    });
    root.addEventListener("focusin", () => place(root, card, link));
    root.addEventListener("focusout", (e) => {
      if (!root.contains(e.relatedTarget)) root.removeAttribute("data-card");
    });
  }
  if (roots.length > 0) {
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Escape") return;
        let hid = false;
        for (const root of roots) {
          if (!root.hasAttribute("data-lz-ready") || root.getAttribute("data-card") === "hidden") continue;
          if (root.matches("[data-hover], :has(:focus-visible)")) {
            root.setAttribute("data-card", "hidden");
            hid = true;
          }
        }
        if (hid) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
  }
}

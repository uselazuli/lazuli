// The context menu: the actions of one row, in the menu element's WAI-ARIA menu over a native popover. With no
// script the row's more button opens the menu by popovertarget (light dismiss and Escape included). This adds the
// ways a context menu opens: a right-click on the row opens it at the pointer; Shift+F10 or the ContextMenu key on
// the focused row opens it under the row's start edge; the more button opens it under itself, at its end edge. The
// menu opens on its first item; Arrow Down and Arrow Up move (and wrap), Home and End jump, a printable character
// moves to the next item that starts with it, Escape closes it and gives focus back to where it was opened from (the
// row or the more button), and leaving it with Tab closes it. Choosing an item closes it the same way. The root's
// data-state and the more button's aria-expanded follow the menu. The menu is always placed by this script, inside
// the view: to the end and below the point where there is room, flipped to the start or above where there is not,
// and it grows from the corner at that point. Opened from the row or the more button it follows them when the page
// scrolls; opened at the pointer it closes on scroll (the point no longer means anything). The page's scroll and
// resize are listened to only while the menu is open. The row gets aria-keyshortcuts and its hint line (while a
// fine pointer can right-click, following a mouse that comes or goes), both only true here.
{
  const GAP = 6;
  const EDGE = 8;
  for (const root of document.querySelectorAll('[data-element="context-menu"]')) {
    const target = root.querySelector('[data-part="target"]');
    const more = root.querySelector('[data-part="more"]');
    const menu = root.querySelector(':scope > [data-part="menu"]');
    const hint = root.querySelector(':scope > [data-part="hint"]');
    if (root.hasAttribute("data-lz-ready") || !target || !menu || typeof menu.showPopover !== "function") continue;
    root.setAttribute("data-lz-ready", "");
    menu.setAttribute("data-placed", "");
    target.setAttribute("aria-keyshortcuts", "Shift+F10");
    if (hint && hint.dataset.hint) {
      const fine = matchMedia("(pointer: fine)");
      const show = (on) => {
        hint.textContent = on ? hint.dataset.hint : "";
        hint.hidden = !on;
        if (!hint.id) return;
        if (on) target.setAttribute("aria-describedby", hint.id);
        else target.removeAttribute("aria-describedby");
      };
      show(fine.matches);
      fine.addEventListener?.("change", (e) => show(e.matches));
    }
    more?.setAttribute("aria-expanded", "false");
    for (const item of menu.querySelectorAll('[role="menuitem"]')) item.tabIndex = -1;

    const items = () => [...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const isOpen = () => menu.matches(":popover-open");
    // Where focus goes back to when the menu closes.
    let from = target;
    // The point the menu opens from, and whether it may hang to the start of it (the more button's end edge).
    let at = { x: 0, y: 0, start: false };
    // How to measure the point again when the page scrolls (null when it was the pointer).
    let measure = null;
    // Whether this script opened the menu (else a project's code did, by popovertarget).
    let ours = false;

    const place = () => {
      if (!isOpen()) return;
      const w = menu.offsetWidth;
      const h = menu.offsetHeight;
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      const endFits = at.x + w <= vw - EDGE;
      const startFits = at.x - w >= EDGE;
      const toStart = at.start ? startFits || !endFits : !endFits && startFits;
      const belowFits = at.y + h <= vh - EDGE;
      const aboveFits = at.y - h - (at.above ?? 0) >= EDGE;
      const up = !belowFits && aboveFits;
      const left = Math.max(EDGE, Math.min(toStart ? at.x - w : at.x, vw - w - EDGE));
      const top = up ? at.y - h - (at.above ?? 0) : belowFits ? at.y : Math.max(EDGE, vh - h - EDGE);
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      menu.style.setProperty("--context-origin", `${toStart ? "right" : "left"} ${up ? "bottom" : "top"}`);
    };
    const open = (point, back, again = null) => {
      measure = again;
      at = point;
      from = back;
      if (!isOpen()) {
        ours = true;
        menu.showPopover();
      }
      place();
      items()[0]?.focus();
    };
    const close = (back) => {
      if (isOpen()) menu.hidePopover();
      if (back) from.focus({ preventScroll: true });
    };
    // Under the row's start edge (the keys), or under the more button's end edge.
    const fromRow = () => {
      const box = target.getBoundingClientRect();
      return { x: box.left + EDGE * 2, y: box.bottom + GAP, above: box.height + GAP * 2 };
    };
    const fromMore = () => {
      const box = more.getBoundingClientRect();
      return { x: box.right, y: box.bottom + GAP, above: box.height + GAP * 2, start: true };
    };

    const onResize = () => close(false);
    const onScroll = (e) => {
      if (!isOpen() || (e.target instanceof Node && menu.contains(e.target))) return;
      if (measure) {
        at = measure();
        place();
      } else close(menu.contains(document.activeElement));
    };
    // The page is listened to from the moment the menu opens to the moment it closes: beforetoggle runs then, and
    // the toggle event comes later.
    menu.addEventListener("beforetoggle", (e) => {
      const opening = e.newState === "open";
      root.setAttribute("data-state", opening ? "open" : "closed");
      more?.setAttribute("aria-expanded", String(opening));
      if (opening) {
        addEventListener("resize", onResize);
        addEventListener("scroll", onScroll, { capture: true, passive: true });
      } else {
        removeEventListener("resize", onResize);
        removeEventListener("scroll", onScroll, { capture: true });
        // A close drops the mark at once: when it comes before the open's toggle event has run, the two events
        // merge into one that never says open, and the mark must not carry over to an open by a project's code.
        ours = false;
      }
    });
    // Opened by popovertarget without the script's own click (a project's code): placed under the more button, even
    // after the script once placed it elsewhere.
    menu.addEventListener("toggle", (e) => {
      if (e.newState !== "open") return;
      if (!ours && more) {
        at = fromMore();
        from = more;
        measure = fromMore;
        place();
      }
      ours = false;
    });

    // A keyboard context menu fires keydown first and then (in some browsers) contextmenu; the second is ignored.
    let keyed = false;
    target.addEventListener("keydown", (e) => {
      if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
        e.preventDefault();
        keyed = true;
        setTimeout(() => (keyed = false), 0);
        const back = e.target === more ? more : target;
        const again = back === more ? fromMore : fromRow;
        open(again(), back, again);
      }
    });
    target.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (keyed) return;
      // A contextmenu with no pointer position came from a key the keydown did not see.
      if (e.button !== 2 && e.clientX === 0 && e.clientY === 0) open(fromRow(), target, fromRow);
      else open({ x: e.clientX, y: e.clientY }, target);
    });
    menu.addEventListener("contextmenu", (e) => e.preventDefault());
    more?.addEventListener("click", (e) => {
      e.preventDefault();
      if (isOpen()) close(true);
      else open(fromMore(), more, fromMore);
    });
    menu.addEventListener("keydown", (e) => {
      const list = items();
      const now = list.indexOf(document.activeElement);
      const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: list.length - 1 }[e.key];
      if (to !== undefined && list.length > 0) {
        e.preventDefault();
        list[(to + list.length) % list.length].focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(true);
      } else if (e.key === "Tab") {
        // Tab leaves the menu: it closes, and the move goes on from where it was opened.
        close(true);
      } else if (e.key.length === 1 && e.key.trim() && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
        const ch = e.key.toLocaleLowerCase();
        const next = [...list.slice(now + 1), ...list.slice(0, now + 1)].find((i) => i.textContent.trim().toLocaleLowerCase().startsWith(ch));
        if (next) {
          e.preventDefault();
          next.focus();
        }
      }
    });
    menu.addEventListener("focusout", (e) => {
      if (isOpen() && e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== from) close(false);
    });
    menu.addEventListener("click", (e) => {
      if (e.target instanceof Element && e.target.closest('[role="menuitem"]')) close(true);
    });
  }
}

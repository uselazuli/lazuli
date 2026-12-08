// The menu: a WAI-ARIA menu button over a native popover, in the voice of the split button's menu. The popover opens,
// closes on Escape and on a press outside with no script; this adds the keys of the pattern: Enter, Space or Arrow
// Down opens the menu on its first item, Arrow Up on its last; in the menu Arrow Down and Arrow Up move (and wrap),
// Home and End jump, a printable character moves to the next item that starts with it, Escape closes it and gives
// focus back to the menu button, and leaving it with Tab closes it. Choosing an item closes the menu and gives focus
// back to the button. aria-expanded follows the menu. Where CSS anchor positioning is missing, the menu is placed
// under its button, above it where there is no room below (again on scroll and resize). The items are
// out of the Tab order (the arrows move between them); the markup leaves them in it, so with no script they stay
// reachable.
{
  const anchored = typeof CSS !== "undefined" && CSS.supports("anchor-name: --a");
  for (const root of document.querySelectorAll('[data-element="menu"]')) {
    const button = root.querySelector(':scope > [data-part="button"]');
    const menu = root.querySelector(':scope > [data-part="menu"]');
    if (root.hasAttribute("data-lz-ready") || !button || !menu || typeof menu.showPopover !== "function") continue;
    root.setAttribute("data-lz-ready", "");
    button.setAttribute("aria-expanded", "false");
    for (const item of menu.querySelectorAll('[role="menuitem"]')) item.tabIndex = -1;

    const items = () => [...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const isOpen = () => menu.matches(":popover-open");
    const place = () => {
      if (anchored || !isOpen()) return;
      const box = button.getBoundingClientRect();
      const height = menu.offsetHeight;
      const left = Math.max(8, Math.min(box.left, document.documentElement.clientWidth - menu.offsetWidth - 8));
      // Under the button; above it where below does not fit and above does; else as low as the view allows.
      const below = box.bottom + 6;
      const above = box.top - 6 - height;
      const top = below + height <= innerHeight - 8 ? below : above >= 8 ? above : Math.max(8, innerHeight - height - 8);
      menu.style.margin = "0";
      menu.style.inset = "auto";
      menu.style.top = `${top}px`;
      menu.style.left = `${left}px`;
    };

    menu.addEventListener("beforetoggle", (e) => button.setAttribute("aria-expanded", String(e.newState === "open")));
    menu.addEventListener("toggle", place);
    if (!anchored) {
      addEventListener("scroll", place, { passive: true, capture: true });
      addEventListener("resize", place);
    }
    const open = (at) => {
      if (!isOpen()) menu.showPopover();
      items().at(at)?.focus();
    };
    const close = (back) => {
      if (isOpen()) menu.hidePopover();
      if (back) button.focus();
    };

    // The script opens and closes the menu itself (Enter and Space click the button), so the first item takes focus
    // at once; with no script popovertarget still opens it.
    button.addEventListener("click", (e) => {
      e.preventDefault();
      if (isOpen()) close(true);
      else open(0);
    });
    button.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        open(e.key === "ArrowDown" ? 0 : -1);
      }
    });
    menu.addEventListener("keydown", (e) => {
      const list = items();
      const at = list.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
      if (to !== undefined && list.length > 0) {
        e.preventDefault();
        list[(to + list.length) % list.length].focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(true);
      } else if (e.key === "Tab") {
        // Tab leaves the menu: it closes, and the move goes on from the button, to the next stop or (Shift) the one before.
        close(true);
      } else if (e.key.length === 1 && e.key.trim() && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
        // Type to move: the next item after the focused one whose text starts with the character.
        const ch = e.key.toLocaleLowerCase();
        const next = [...list.slice(at + 1), ...list.slice(0, at + 1)].find((i) => i.textContent.trim().toLocaleLowerCase().startsWith(ch));
        if (next) {
          e.preventDefault();
          next.focus();
        }
      }
    });
    menu.addEventListener("focusout", (e) => {
      // Only a move of focus to somewhere else closes it (a press on a button does not focus it in every browser,
      // so a null target says nothing).
      if (isOpen() && e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== button) close(false);
    });
    menu.addEventListener("click", (e) => {
      if (e.target instanceof Element && e.target.closest('[role="menuitem"]')) close(true);
    });
  }
}

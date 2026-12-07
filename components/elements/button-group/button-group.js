// The split form is a WAI-ARIA menu button over a native popover. The popover opens, closes on Escape and on a
// click outside with no script; this adds the keys of the pattern: Enter, Space or Arrow Down opens the menu on its
// first item, Arrow Up on its last; in the menu Arrow Down and Arrow Up move (and wrap), Home and End jump, Escape
// closes it and gives focus back to the menu button, and leaving it with Tab closes it and goes on from the menu
// button. aria-expanded follows the menu. Each menu gets its own id, so a page can hold several. Where CSS anchor
// positioning is missing, the menu is placed under the group, aligned to its end edge. The items are out of the Tab
// order (the arrows move between them); the markup leaves them in it, so with no script they stay reachable.
const anchored = typeof CSS !== "undefined" && CSS.supports("anchor-name: --a");
let count = 0;

for (const root of document.querySelectorAll('[data-element="button-group"][data-form="split"]')) {
  const toggle = root.querySelector(':scope > [data-part="toggle"]');
  const menu = root.querySelector(':scope > [data-part="menu"]');
  if (root.hasAttribute("data-lz-ready") || !toggle || !menu || typeof menu.showPopover !== "function") continue;
  root.setAttribute("data-lz-ready", "");
  menu.id = `${menu.id || "lz-split-menu"}-${++count}`;
  toggle.setAttribute("popovertarget", menu.id);
  toggle.setAttribute("aria-controls", menu.id);
  for (const item of menu.querySelectorAll('[role="menuitem"]')) item.tabIndex = -1;

  const items = () => [...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
  const isOpen = () => menu.matches(":popover-open");

  // aria-expanded follows the menu however it opens or closes (light dismiss included), before it shows.
  menu.addEventListener("beforetoggle", (e) => {
    toggle.setAttribute("aria-expanded", String(e.newState === "open"));
    if (e.newState !== "open" || anchored) return;
    const box = root.getBoundingClientRect();
    menu.style.margin = "0";
    menu.style.inset = "auto";
    menu.style.top = `${box.bottom + 6}px`;
    menu.style.right = `${Math.max(0, document.documentElement.clientWidth - box.right)}px`;
  });
  const open = (at) => {
    if (!isOpen()) menu.showPopover();
    items().at(at)?.focus();
  };
  const close = (back) => {
    if (isOpen()) menu.hidePopover();
    if (back) toggle.focus();
  };

  // The script opens and closes the menu itself (Enter and Space click the button), so the first item takes focus
  // at once; with no script popovertarget still opens it.
  toggle.addEventListener("click", (e) => {
    e.preventDefault();
    if (isOpen()) close(true);
    else open(0);
  });
  toggle.addEventListener("keydown", (e) => {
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
      // Tab leaves the menu: it closes, and the move goes on from the menu button (Shift: to the stop before it).
      close(true);
    }
  });
  menu.addEventListener("focusout", (e) => {
    if (isOpen() && !menu.contains(e.relatedTarget) && e.relatedTarget !== toggle) close(false);
  });
  menu.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest('[role="menuitem"]')) close(true);
  });
}

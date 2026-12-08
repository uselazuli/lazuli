// Tree: the tree view of the WAI-ARIA practices, single select, selection apart from focus. One item is in the tab
// order (the chosen one, or the first); the keys move among the items that show:
//   Down and Up: the next and the previous item that shows, opening and closing nothing.
//   Right: on a closed branch opens it; on an open branch goes to its first child; on an item does nothing.
//   Left: on an open branch closes it; elsewhere goes to the parent branch.
//   Home and End: the first and the last item that shows.
//   Enter and Space: choose the item (aria-selected="true", on it alone); on a branch also open or close it.
//   * opens every branch beside the one in focus; a letter goes to the next item that starts with it.
// Right and Left swap in a right-to-left page. A click chooses the item, and opens or closes a branch.
// The markup is plain nested lists (data-part tree, group and item; an item holding a group is a branch); the script
// gives them the roles tree, group and treeitem, aria-expanded on each branch and the roving tabindex. A branch
// marked data-closed starts closed; the item marked data-chosen is the chosen one (aria-selected="true"). With no
// script every branch shows open and the tree reads as a nested list. Closing a branch that holds the tab stop gives
// the stop to the branch. The chevron turns over --lz-dur-1 in
// the CSS; the group of a branch that opens fades in over --lz-dur-1, and under reduced motion or the still look it
// shows at once.
{
  const REDUCE = "(prefers-reduced-motion: reduce)";
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (matchMedia(REDUCE).matches || document.documentElement.getAttribute("data-lz-motion") === "still");
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? Math.max(0, parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1)) : 0;
  };

  for (const root of document.querySelectorAll('[data-element="tree"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    const tree = root.querySelector('[data-part="tree"]');
    if (!tree) continue;
    const all = [...tree.querySelectorAll('[data-part="item"]')];
    if (all.length === 0) continue;
    tree.setAttribute("role", "tree");
    for (const g of tree.querySelectorAll('[data-part="group"]')) g.setAttribute("role", "group");
    for (const item of all) {
      item.setAttribute("role", "treeitem");
      if (item.querySelector(':scope > [data-part="group"]')) item.setAttribute("aria-expanded", "true");
      if (item.hasAttribute("data-chosen")) item.setAttribute("aria-selected", "true");
    }
    const group = (item) => item.querySelector(':scope > [role="group"]');
    const branch = (item) => item.hasAttribute("aria-expanded");
    const open = (item) => item.getAttribute("aria-expanded") === "true";
    const parent = (item) => item.parentElement?.closest('[role="treeitem"]');
    const label = (item) => (item.querySelector(':scope > [data-part="row"] [data-part="label"]')?.textContent ?? "").trim().toLowerCase();
    // An item shows when every branch above it is open.
    const shows = (item) => {
      for (let p = parent(item); p; p = parent(p)) if (!open(p)) return false;
      return true;
    };
    const visible = () => all.filter(shows);

    const setOpen = (item, on, animate) => {
      if (!branch(item) || open(item) === on) return;
      item.setAttribute("aria-expanded", String(on));
      const g = group(item);
      if (g) g.hidden = !on;
      if (on && animate && g && !still()) {
        g.animate?.({ opacity: [0, 1] }, { duration: ms(root, "--lz-dur-1"), easing: getComputedStyle(root).getPropertyValue("--lz-ease-out").trim() || "ease-out" });
      }
      // The tab stop never stays inside a closed branch.
      const stop = all.find((i) => i.tabIndex === 0);
      if (!on && stop && !shows(stop)) setStop(item);
    };
    const setStop = (item) => {
      for (const i of all) i.tabIndex = i === item ? 0 : -1;
    };
    const go = (item) => {
      if (!item) return;
      setStop(item);
      item.focus();
    };
    const choose = (item) => {
      for (const i of all) if (i !== item) i.removeAttribute("aria-selected");
      item.setAttribute("aria-selected", "true");
    };

    for (const item of all) {
      if (branch(item) && item.hasAttribute("data-closed")) setOpen(item, false, false);
    }
    const chosen = all.find((i) => i.getAttribute("aria-selected") === "true" && shows(i));
    setStop(chosen ?? visible()[0]);

    tree.addEventListener("click", (e) => {
      const row = e.target.closest('[data-part="row"]');
      const item = row?.parentElement;
      if (!item || item.getAttribute("role") !== "treeitem" || !tree.contains(item)) return;
      choose(item);
      if (branch(item)) setOpen(item, !open(item), true);
      go(item);
    });

    tree.addEventListener("keydown", (e) => {
      const item = e.target.closest('[role="treeitem"]');
      if (!item || e.altKey || e.ctrlKey || e.metaKey) return;
      const shown = visible();
      const at = shown.indexOf(item);
      const rtl = getComputedStyle(root).direction === "rtl";
      let key = e.key;
      if (rtl && key === "ArrowRight") key = "ArrowLeft";
      else if (rtl && key === "ArrowLeft") key = "ArrowRight";
      if (key === "ArrowDown") go(shown[at + 1]);
      else if (key === "ArrowUp") go(shown[at - 1]);
      else if (key === "Home") go(shown[0]);
      else if (key === "End") go(shown[shown.length - 1]);
      else if (key === "ArrowRight") {
        if (branch(item) && !open(item)) setOpen(item, true, true);
        else if (branch(item)) go(group(item)?.querySelector(':scope > [role="treeitem"]'));
      } else if (key === "ArrowLeft") {
        if (branch(item) && open(item)) setOpen(item, false, true);
        else go(parent(item));
      } else if (key === "Enter" || key === " ") {
        choose(item);
        if (branch(item)) setOpen(item, !open(item), true);
      } else if (key === "*") {
        const siblings = item.parentElement ? [...item.parentElement.children] : [];
        for (const s of siblings) setOpen(s, true, true);
      } else if (key.length === 1 && /\S/.test(key)) {
        const ch = key.toLowerCase();
        const next = [...shown.slice(at + 1), ...shown.slice(0, at)].find((i) => label(i).startsWith(ch));
        if (next) go(next);
      } else return;
      e.preventDefault();
    });
    root.setAttribute("data-lz-ready", "");
  }
}

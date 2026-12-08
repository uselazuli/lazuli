// Tabs: the WAI-ARIA tabs pattern with automatic activation. Left and Right move to the previous and next tab (Up and
// Down when the list is vertical); they wrap, swap in a right-to-left page and skip a tab with aria-disabled="true".
// Home and End go to the first and last. The tab under focus is selected and its panel shown, the others hidden; only
// the selected tab is in the tab order, and Tab goes on into the panel: a panel keeps its tabindex="0" only while it
// holds nothing focusable, otherwise Tab goes on to the panel's first control. A click selects a tab too. The root
// gets data-lz-ready, which the CSS reads to draw the row of tabs: with no script every panel shows under its caption.
// A row wider than its box scrolls; data-more on the list names the end (start, end or both) with tabs out of view,
// and the CSS fades that end.
// sliding-indicator: one plate (aria-hidden) sits under the selected tab. On a change it moves through
// lazuliMotion.flip, which takes the look's duration and curve and turns the move into a short fade under reduced
// motion and on the still look. The plate is the panel's own sheet, and a label only goes from the quieter ink to the
// full ink, never to the paper color, so the text reads on every frame of the move. With no runtime the plate moves
// at once.
{
  for (const root of document.querySelectorAll('[data-element="tabs"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    const list = root.querySelector(':scope > [role="tablist"]');
    const tabs = list ? [...list.querySelectorAll(':scope > [role="tab"]')] : [];
    const panels = tabs.map((t) => root.querySelector(`#${CSS.escape(t.getAttribute("aria-controls") ?? "")}`));
    if (tabs.length === 0 || panels.some((p) => !p)) continue;
    const vertical = list.getAttribute("aria-orientation") === "vertical";
    const off = (t) => t.getAttribute("aria-disabled") === "true";

    const focusable = 'a[href], button, input, select, textarea, iframe, summary, [contenteditable], [tabindex]:not([tabindex="-1"])';
    for (const p of panels) if (p.querySelector(focusable)) p.removeAttribute("tabindex");

    // An end has more when its outermost tab reaches past the list's box.
    const more = () => {
      const box = list.getBoundingClientRect();
      const a = tabs[0].getBoundingClientRect();
      const b = tabs[tabs.length - 1].getBoundingClientRect();
      const rtl = getComputedStyle(root).direction === "rtl";
      const ends = [];
      if (rtl ? a.right > box.right + 1 : a.left < box.left - 1) ends.push("start");
      if (rtl ? b.left < box.left - 1 : b.right > box.right + 1) ends.push("end");
      list.setAttribute("data-more", ends.join(" "));
    };
    list.addEventListener("scroll", more, { passive: true });
    new ResizeObserver(more).observe(list);

    let plate = null;
    const place = () => {
      const on = tabs.find((t) => t.getAttribute("aria-selected") === "true");
      if (!plate || !on) return;
      plate.style.setProperty("--tab-x", `${on.offsetLeft}px`);
      plate.style.setProperty("--tab-w", `${on.offsetWidth}px`);
    };
    if (root.getAttribute("data-form") === "sliding-indicator") {
      plate = document.createElement("span");
      plate.setAttribute("data-part", "plate");
      plate.setAttribute("aria-hidden", "true");
      list.prepend(plate);
      // A tab changes width when the fonts arrive or the page reflows: the plate follows at once.
      new ResizeObserver(place).observe(list);
      for (const t of tabs) new ResizeObserver(place).observe(t);
    }

    const select = (i, focus) => {
      tabs.forEach((t, j) => {
        t.setAttribute("aria-selected", String(i === j));
        t.tabIndex = i === j ? 0 : -1;
        panels[j].hidden = i !== j;
      });
      if (!focus) return;
      tabs[i].focus();
      // focus() leaves a tab half out of a scrolled row; the chosen tab comes fully into view.
      tabs[i].scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    const choose = (i) => {
      if (tabs[i].getAttribute("aria-selected") === "true") {
        tabs[i].focus();
        return;
      }
      select(i, true);
      if (!plate) return;
      if (window.lazuliMotion) window.lazuliMotion.flip(list, place);
      else place();
    };

    const first = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true" && !off(t));
    select(first >= 0 ? first : Math.max(0, tabs.findIndex((t) => !off(t))), false);
    place();
    more();

    tabs.forEach((t, i) => {
      t.addEventListener("click", () => {
        if (!off(t)) choose(i);
      });
      t.addEventListener("keydown", (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const n = tabs.length;
        const step = (by) => {
          let k = i;
          for (let s = 0; s < n; s++) {
            k = (k + by + n) % n;
            if (!off(tabs[k])) return k;
          }
          return i;
        };
        const edge = (from, by) => {
          for (let k = from; k >= 0 && k < n; k += by) if (!off(tabs[k])) return k;
          return i;
        };
        const rtl = getComputedStyle(root).direction === "rtl";
        const keys = vertical
          ? { ArrowDown: 1, ArrowUp: -1 }
          : { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };
        let to;
        if (e.key in keys) to = step(keys[e.key]);
        else if (e.key === "Home") to = edge(0, 1);
        else if (e.key === "End") to = edge(n - 1, -1);
        else return;
        e.preventDefault();
        choose(to);
      });
    });
    root.setAttribute("data-lz-ready", "");
  }
}

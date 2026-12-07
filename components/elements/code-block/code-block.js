// The code block keeps the value of its copy button equal to the code shown, so the copy button (its own script)
// copies that code; when the browser refuses to copy, the code shown is selected for the person to copy by hand.
// tabs: the WAI-ARIA tabs pattern with automatic activation. Left and Right move to the previous and next tab (they
// wrap, and swap in a right-to-left page), Home and End to the first and last; the tab under focus is selected and its
// panel shown, the others hidden; only the selected tab is in the tab order. A click selects a tab too. The root gets
// data-lz-ready, which the CSS reads to draw the tab row (with no script every panel shows under its caption).
{
  for (const root of document.querySelectorAll('[data-element="code-block"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const panels = tabs.map((t) => root.querySelector(`#${CSS.escape(t.getAttribute("aria-controls") ?? "")}`));
    if (panels.some((p) => !p)) continue;
    const copy = root.querySelector('[data-element="copy-button"]');
    const value = copy?.querySelector(':scope > [data-part="value"]');
    const shownCode = () => (tabs.length > 0 ? panels.find((p) => !p.hidden) : root)?.querySelector("pre code");
    const sync = () => {
      if (value) value.textContent = shownCode()?.textContent ?? "";
    };
    const select = (i, focus) => {
      tabs.forEach((t, j) => {
        t.setAttribute("aria-selected", String(i === j));
        t.tabIndex = i === j ? 0 : -1;
        panels[j].hidden = i !== j;
      });
      if (focus) tabs[i].focus();
      sync();
    };
    if (tabs.length > 0) {
      select(Math.max(0, tabs.findIndex((t) => t.getAttribute("aria-selected") === "true")), false);
      tabs.forEach((t, i) => {
        t.addEventListener("click", () => select(i, true));
        t.addEventListener("keydown", (e) => {
          const n = tabs.length;
          const rtl = getComputedStyle(root).direction === "rtl";
          const next = (i + 1) % n;
          const previous = (i - 1 + n) % n;
          const to = { ArrowRight: rtl ? previous : next, ArrowLeft: rtl ? next : previous, Home: 0, End: n - 1 }[e.key];
          if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          select(to, true);
        });
      });
    } else {
      sync();
    }
    if (copy) {
      new MutationObserver(() => {
        const code = shownCode();
        if (copy.getAttribute("data-state") !== "failed" || !code) return;
        const range = document.createRange();
        range.selectNodeContents(code);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }).observe(copy, { attributes: true, attributeFilter: ["data-state"] });
    }
    root.setAttribute("data-lz-ready", "");
  }
}

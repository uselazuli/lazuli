// The toast region. Each toast gets a dismiss button (named by the region's data-close) and Escape in a toast
// dismisses it. A toast with no action leaves by itself after SHOWN ms; one with an action (data-part="action") stays
// until it is dismissed, since the person may still want to act. While the pointer is over the region, focus is in
// it or the page is hidden, every timer stops (data-state="paused" on the root) and then goes on with the time it had
// left. A toast added to the list later is armed the same way and marked data-new, so the CSS lets it rise in. A
// leaving toast is marked data-state="leaving" and inert, and removed once its fade ends; if focus was in it, focus
// goes to the next control after it in the page (else the one before), never to the page itself.
{
  // How long a toast with no action stays, in ms: a design choice (our claim), time to read a short sentence twice.
  const SHOWN = 8000;
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled], [type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  // The control focus goes to when `gone` leaves: the next one after it in the page, else the last one before it.
  const nextFocus = (gone) => {
    const all = [...document.querySelectorAll(FOCUSABLE)].filter((c) => !gone.contains(c) && !c.closest("[inert]") && c.checkVisibility());
    return all.find((c) => gone.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) ?? all.findLast((c) => gone.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_PRECEDING);
  };
  for (const root of document.querySelectorAll('[data-element="toast"]')) {
    const stack = root.querySelector(':scope > [data-part="stack"]');
    if (root.hasAttribute("data-lz-ready") || !stack) continue;
    root.setAttribute("data-lz-ready", "");
    const timers = new Map();
    let hovered = false;
    let focused = false;
    const paused = () => hovered || focused || document.visibilityState === "hidden";

    const leave = (toast) => {
      if (toast.getAttribute("data-state") === "leaving") return;
      clearTimeout(timers.get(toast)?.id);
      timers.delete(toast);
      if (toast.contains(document.activeElement)) nextFocus(toast)?.focus();
      toast.setAttribute("data-state", "leaving");
      toast.inert = true;
      // Removed once its own fade and sink end; at once when nothing runs (no duration, or not rendered).
      Promise.allSettled(toast.getAnimations().map((a) => a.finished)).then(() => {
        toast.remove();
        if (!root.contains(document.activeElement)) focused = false;
        sync();
      });
    };
    const run = (toast) => {
      const t = timers.get(toast);
      if (!t || t.id) return;
      t.from = Date.now();
      t.id = setTimeout(() => leave(toast), t.left);
    };
    const hold = (toast) => {
      const t = timers.get(toast);
      if (!t?.id) return;
      clearTimeout(t.id);
      t.id = 0;
      t.left = Math.max(0, t.left - (Date.now() - t.from));
    };
    const sync = () => {
      const stop = paused();
      root.setAttribute("data-state", stop ? "paused" : "running");
      for (const toast of timers.keys()) (stop ? hold : run)(toast);
    };
    const arm = (toast) => {
      if (toast.hasAttribute("data-lz-ready")) return;
      toast.setAttribute("data-lz-ready", "");
      if (!toast.querySelector('[data-part="close"]')) {
        const close = document.createElement("button");
        close.type = "button";
        close.setAttribute("data-part", "close");
        close.setAttribute("aria-label", root.dataset.close || "Dismiss");
        close.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
        close.addEventListener("click", () => leave(toast));
        toast.append(close);
      }
      if (!toast.querySelector('[data-part="action"]')) {
        timers.set(toast, { id: 0, left: SHOWN, from: 0 });
        if (!paused()) run(toast);
      }
    };

    for (const toast of stack.querySelectorAll(':scope > [data-part="toast"]')) arm(toast);
    new MutationObserver((records) => {
      for (const r of records) {
        for (const node of r.addedNodes) {
          if (node.nodeType !== 1 || node.getAttribute("data-part") !== "toast") continue;
          node.setAttribute("data-new", "");
          arm(node);
        }
        for (const node of r.removedNodes) timers.delete(node);
      }
    }).observe(stack, { childList: true });

    root.addEventListener("pointerenter", () => {
      hovered = true;
      sync();
    });
    root.addEventListener("pointerleave", () => {
      hovered = false;
      sync();
    });
    root.addEventListener("focusin", () => {
      focused = true;
      sync();
    });
    // Moving focus between the controls of the region is not leaving it.
    root.addEventListener("focusout", (e) => {
      if (root.contains(e.relatedTarget)) return;
      focused = false;
      sync();
    });
    document.addEventListener("visibilitychange", sync);
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const toast = e.target.closest?.('[data-part="toast"]');
      if (!toast || !stack.contains(toast)) return;
      e.preventDefault();
      leave(toast);
    });
    sync();
  }
}

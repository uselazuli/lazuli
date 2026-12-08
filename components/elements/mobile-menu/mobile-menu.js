// The mobile menu: a modal dialog opened by its button. With no script the invoker commands (commandfor and command)
// open and close it, and closedby="any" closes it on Escape and on a click on the backdrop. This keeps aria-expanded
// on the button and data-state ("open" or "closed") on the root in step with the dialog however it opens or closes,
// wraps Tab and Shift+Tab inside the open menu, closes it when one of its links is taken, gives focus back to the
// button when it closes, and stands in for the invoker commands and closedby where a browser lacks them.
{
  const commands = typeof HTMLButtonElement !== "undefined" && "command" in HTMLButtonElement.prototype;
  const closedBy = typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype;
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled], [type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  for (const root of document.querySelectorAll('[data-element="mobile-menu"]')) {
    const button = root.querySelector('[data-part="open"]');
    const panel = root.querySelector('[data-part="panel"]');
    const close = root.querySelector('[data-part="close"]');
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    if (!button || !panel || typeof panel.showModal !== "function") continue;
    root.setAttribute("data-state", panel.open ? "open" : "closed");

    if (!commands) {
      button.addEventListener("click", () => {
        if (!panel.open) panel.showModal();
      });
      close?.addEventListener("click", () => panel.close());
    }
    if (!closedBy) {
      // A click that lands on the dialog box itself, outside its content, is a click on the backdrop.
      panel.addEventListener("click", (e) => {
        if (e.target !== panel) return;
        const r = panel.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) panel.close();
      });
    }

    const sync = () => {
      button.setAttribute("aria-expanded", String(panel.open));
      root.setAttribute("data-state", panel.open ? "open" : "closed");
    };
    new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ["open"] });
    panel.addEventListener("close", () => {
      sync();
      if (!document.activeElement || document.activeElement === document.body || panel.contains(document.activeElement)) button.focus();
    });

    panel.addEventListener("click", (e) => {
      if (e.target instanceof Element && e.target.closest("a[href]")) panel.close();
    });
    panel.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const stops = [...panel.querySelectorAll(FOCUSABLE)].filter((el) => el.checkVisibility());
      if (stops.length === 0) return;
      const at = stops.indexOf(document.activeElement);
      if (e.shiftKey && at <= 0) {
        e.preventDefault();
        stops.at(-1).focus();
      } else if (!e.shiftKey && at === stops.length - 1) {
        e.preventDefault();
        stops[0].focus();
      }
    });
  }
}

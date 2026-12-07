// The drawer. The opener shows it as a modal with the invoker command show-modal, and closedby="any" closes it on a
// press on the backdrop; where a browser has neither, this script does both itself. When it closes, focus goes
// back to the opener without scrolling the page.
{
  const commands = typeof HTMLButtonElement !== "undefined" && "commandForElement" in HTMLButtonElement.prototype;
  const lightDismiss = typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype;
  for (const root of document.querySelectorAll('[data-element="drawer"]')) {
    const opener = root.querySelector(':scope > [data-part="opener"]');
    const drawer = root.querySelector(":scope > dialog");
    if (root.hasAttribute("data-lz-ready") || !opener || !drawer || typeof drawer.showModal !== "function") continue;
    root.setAttribute("data-lz-ready", "");
    if (!commands) opener.addEventListener("click", () => drawer.open || drawer.showModal());
    if (!lightDismiss) {
      // A press on the dialog itself, outside its box, is a press on the backdrop.
      drawer.addEventListener("click", (e) => {
        if (e.target !== drawer) return;
        const box = drawer.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) drawer.close();
      });
    }
    drawer.addEventListener("close", () => {
      const at = document.activeElement;
      if (!at || at === document.body || drawer.contains(at)) opener.focus({ preventScroll: true });
    });
  }
}

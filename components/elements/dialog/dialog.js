// The dialog. The opener shows it as a modal with the invoker command show-modal; where a browser has no invoker
// commands, this script calls showModal() itself. Before the sheet opens or closes it is told where the opener is
// (--dialog-from-x and --dialog-from-y, the opener's center from the center of the view), so it grows out of the
// opener and goes back into it. When it closes, focus goes back to the opener without scrolling the page.
{
  const commands = typeof HTMLButtonElement !== "undefined" && "commandForElement" in HTMLButtonElement.prototype;
  for (const root of document.querySelectorAll('[data-element="dialog"]')) {
    const opener = root.querySelector(':scope > [data-part="opener"]');
    const dialog = root.querySelector(":scope > dialog");
    if (root.hasAttribute("data-lz-ready") || !opener || !dialog || typeof dialog.showModal !== "function") continue;
    root.setAttribute("data-lz-ready", "");
    const measure = () => {
      const box = opener.getBoundingClientRect();
      if (!box.width) return;
      dialog.style.setProperty("--dialog-from-x", `${Math.round(box.left + box.width / 2 - innerWidth / 2)}px`);
      dialog.style.setProperty("--dialog-from-y", `${Math.round(box.top + box.height / 2 - innerHeight / 2)}px`);
    };
    opener.addEventListener("click", () => {
      measure();
      if (!commands && !dialog.open) dialog.showModal();
    });
    dialog.addEventListener("beforetoggle", measure);
    dialog.addEventListener("close", () => {
      const at = document.activeElement;
      if (!at || at === document.body || dialog.contains(at)) opener.focus({ preventScroll: true });
    });
  }
}

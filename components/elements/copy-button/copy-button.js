// The copy button copies the text of its value. It writes to the clipboard, or where the browser refuses selects the
// value and asks it to copy; if that fails too, the value stays selected for the person. The root's data-state says
// what happened (copied or failed, back to idle after SHOWN ms), and the polite live region reads the text of
// data-copied or data-failed. A second copy with the same news changes the region by one invisible space so it is
// read again.
{
  // How long the done text stays on the button, in ms: a design choice (our claim), long enough to read one word.
  const SHOWN = 2000;
  for (const root of document.querySelectorAll('[data-element="copy-button"]')) {
    const button = root.querySelector(":scope > button");
    const value = root.querySelector(':scope > [data-part="value"]');
    const status = root.querySelector(':scope > [data-part="status"]');
    if (root.hasAttribute("data-lz-ready") || !button || !value) continue;
    root.setAttribute("data-lz-ready", "");
    let timer = 0;
    const select = () => {
      const range = document.createRange();
      range.selectNodeContents(value);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    };
    const write = async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
      select();
      try {
        if (document.execCommand("copy")) {
          getSelection().removeAllRanges();
          return true;
        }
      } catch {}
      return false;
    };
    const say = (text) => {
      if (!status || !text) return;
      status.textContent = status.textContent === text ? `${text} ` : text;
    };
    button.addEventListener("click", async () => {
      if (button.disabled || button.getAttribute("aria-disabled") === "true") return;
      const ok = await write(value.textContent.trim());
      clearTimeout(timer);
      root.setAttribute("data-state", ok ? "copied" : "failed");
      say(ok ? status?.dataset.copied : status?.dataset.failed);
      if (ok) timer = setTimeout(() => root.setAttribute("data-state", "idle"), SHOWN);
    });
  }
}

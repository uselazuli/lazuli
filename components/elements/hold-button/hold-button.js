// A hold button confirms only after a full hold: the pointer, Space or Enter held down for HOLD ms. While held, the
// root carries data-state="holding" and --hold-p (0 to 1) fills the ring; a release, a pointer that leaves, or focus
// that moves before the end cancels (data-state="idle", the ring empties). At the end the root gets
// data-state="done", the button aria-disabled="true", the hint (a polite live region the button points at) takes
// the text of data-done, and the root fires a bubbling "hold-confirm" event: act on that event, never on click.
// Under reduced motion and on the still look the ring fills in quarter steps instead of a sweep.
{
  // How long a hold lasts, in ms: a design choice (our claim), long enough not to happen by accident and short
  // enough not to tire. It is not an animation duration, so the still look keeps it.
  const HOLD = 1000;
  // The runtime's answer when it is there; with no runtime the same two signals, read here.
  const still = () =>
    window.lazuliMotion
      ? window.lazuliMotion.prefersStill()
      : document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const root of document.querySelectorAll('[data-element="hold-button"]')) {
    const button = root.querySelector(":scope > button");
    if (root.hasAttribute("data-lz-ready") || !button) continue;
    root.setAttribute("data-lz-ready", "");
    const hint = root.querySelector(':scope > [data-part="hint"]');
    let start = 0;
    let frame = 0;
    const progress = (p) => root.style.setProperty("--hold-p", String(p));
    const inactive = () => button.disabled || button.getAttribute("aria-disabled") === "true";
    const tick = (now) => {
      const p = Math.min(1, Math.max(0, (now - start) / HOLD));
      progress(still() ? Math.floor(p * 4) / 4 : p);
      if (p < 1) {
        frame = requestAnimationFrame(tick);
        return;
      }
      frame = 0;
      root.setAttribute("data-state", "done");
      button.setAttribute("aria-disabled", "true");
      if (hint && root.dataset.done) hint.textContent = root.dataset.done;
      root.dispatchEvent(new CustomEvent("hold-confirm", { bubbles: true }));
    };
    const begin = () => {
      if (frame || inactive()) return;
      root.setAttribute("data-state", "holding");
      start = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const cancel = () => {
      if (!frame) return;
      cancelAnimationFrame(frame);
      frame = 0;
      root.setAttribute("data-state", "idle");
      progress(0);
    };
    const isKey = (e) => e.key === " " || e.key === "Enter";
    button.addEventListener("pointerdown", (e) => {
      if (e.button === 0) begin();
    });
    for (const type of ["pointerup", "pointerleave", "pointercancel", "blur"]) button.addEventListener(type, cancel);
    button.addEventListener("keydown", (e) => {
      if (!isKey(e)) return;
      e.preventDefault();
      if (!e.repeat) begin();
    });
    button.addEventListener("keyup", (e) => {
      if (!isKey(e)) return;
      e.preventDefault();
      cancel();
    });
    // A long press on touch opens no menu while it holds.
    button.addEventListener("contextmenu", (e) => {
      if (frame) e.preventDefault();
    });
  }
}

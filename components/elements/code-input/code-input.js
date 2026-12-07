// The code input keeps one real input (autocomplete one-time-code) and draws its digits in the cells behind it. It
// keeps digits only (a typed letter or space is dropped, the caret stays at the end of what is kept), takes a paste
// such as "481 205" or "481-205" whole and fills the cells from the caret, and stops at the input's maxlength. Each
// cell gets data-state "filled" or, for the cell the caret is in while the input has focus, "active" ("selected" for
// each cell a selection covers, such as Select All); the root gets
// data-state "empty", "filling" or "complete". A digit written pops in from 60% on --lz-ease-spring for --lz-dur-2;
// a pasted run pops cell after cell, --lz-stagger apart. Under reduced motion and on the still look nothing moves.
// Validity stays the input's own (its pattern), so field-message reads it.
{
  const still = () =>
    window.lazuliMotion
      ? window.lazuliMotion.prefersStill()
      : document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1) : 0;
  };
  const digitsOf = (s) => s.replace(/[^0-9]/g, "");

  for (const root of document.querySelectorAll('[data-element="code-input"]')) {
    const input = root.querySelector('input[data-part="input"]');
    const cells = [...root.querySelectorAll('[data-part="cell"]')];
    if (root.hasAttribute("data-lz-ready") || !input || cells.length === 0) continue;
    root.setAttribute("data-lz-ready", "");
    const size = () => (input.maxLength > 0 ? Math.min(input.maxLength, cells.length) : cells.length);

    const pop = (cell, delay) => {
      const digit = cell.firstElementChild;
      const duration = ms(root, "--lz-dur-2");
      if (!digit || still() || duration === 0 || !digit.animate) return;
      const frames = { scale: [0.6, 1], opacity: [0, 1] };
      const easing = getComputedStyle(root).getPropertyValue("--lz-ease-spring").trim();
      for (const e of [easing, "ease-out"]) {
        try {
          digit.animate(frames, { duration, delay, easing: e || "ease-out", fill: "backwards" });
          return;
        } catch {}
      }
    };
    const paint = () => {
      const value = input.value;
      const n = size();
      const focused = document.activeElement === input;
      const at = Math.min(input.selectionStart ?? value.length, n - 1);
      // A selection (Select All, Shift+Arrow) marks the cells it covers; a caret marks one cell.
      const from = input.selectionStart ?? 0;
      const to = Math.min(input.selectionEnd ?? from, value.length);
      const marked = focused && to > from;
      cells.forEach((cell, i) => {
        const ch = value[i] ?? "";
        if ((cell.firstElementChild?.textContent ?? "") !== ch) {
          if (ch) {
            const digit = document.createElement("span");
            digit.setAttribute("data-part", "digit");
            digit.textContent = ch;
            cell.replaceChildren(digit);
          } else cell.replaceChildren();
        }
        const state = marked ? (i >= from && i < to ? "selected" : i < value.length ? "filled" : null) : focused && i === at ? "active" : i < value.length ? "filled" : null;
        if (state) cell.setAttribute("data-state", state);
        else cell.removeAttribute("data-state");
      });
      root.setAttribute("data-state", value.length === 0 ? "empty" : value.length >= n ? "complete" : "filling");
    };
    // Sets the kept digits and puts the caret where it belongs; pops each cell whose digit is new since the last keep.
    let last = input.value;
    const keep = (next, caret) => {
      if (input.value !== next) input.value = next;
      try {
        input.setSelectionRange(caret, caret);
      } catch {}
      paint();
      const step = ms(root, "--lz-stagger");
      let k = 0;
      for (let i = 0; i < next.length; i++) if (next[i] !== last[i]) pop(cells[i], step * k++);
      last = next;
    };

    input.addEventListener("input", () => {
      const raw = input.value;
      const caret = input.selectionStart ?? raw.length;
      const clean = digitsOf(raw).slice(0, size());
      keep(clean, Math.min(digitsOf(raw.slice(0, caret)).length, clean.length));
    });
    // A paste is cleaned before it lands, so a code with spaces or dashes fills every cell instead of being cut.
    input.addEventListener("paste", (e) => {
      const text = e.clipboardData?.getData("text") ?? "";
      e.preventDefault();
      const got = digitsOf(text);
      if (!got || input.readOnly || input.disabled) return;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      const next = (input.value.slice(0, start) + got + input.value.slice(end)).slice(0, size());
      input.value = next;
      input.setSelectionRange(Math.min(start + got.length, next.length), Math.min(start + got.length, next.length));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    for (const type of ["focus", "blur", "keyup", "click", "select", "selectionchange"]) input.addEventListener(type, paint);
    paint();
  }
}

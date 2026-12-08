// The range is a native <input type="range"> (two in the dual form), so the keys are the browser's: Arrow Left and
// Arrow Down step down, Arrow Right and Arrow Up step up, Page Up and Page Down take bigger steps, Home and End go to
// the ends. The script keeps the drawn fill in step (--range-from and --range-to on the root, read by the CSS, which
// is right with no script for the value the page starts with), writes how each value reads into aria-valuetext and
// into the output at the end of the label row (data-format, "{n}" is the number; the dual form joins its two values
// with data-between). In the dual form the two thumbs cannot pass each other (the one being moved stops at the
// other), the thumb moved last is on top, and a press on the bare track moves the nearer thumb there. In the ticks
// form a click on a mark's label moves the value to that mark. Nothing here animates: the thumb's lift and press are
// CSS transitions with a reduced-motion version. With no script the inputs still post their values, but the output
// keeps the starting value and the dual thumbs can pass each other.
{
  for (const root of document.querySelectorAll('[data-element="range"]')) {
    const inputs = [...root.querySelectorAll('input[data-part="input"]')];
    if (root.hasAttribute("data-lz-ready") || inputs.length === 0) continue;
    root.setAttribute("data-lz-ready", "");
    const output = root.querySelector('[data-part="value"]');
    const track = root.querySelector('[data-part="track"]');
    const dual = inputs.length === 2;
    const [low, high] = dual ? inputs : [null, inputs[0]];
    const read = (input) => (root.dataset.format || "{n}").replace("{n}", input.value);

    const update = (moved) => {
      if (dual && Number(low.value) > Number(high.value)) {
        if (moved === low) low.value = high.value;
        else high.value = low.value;
      }
      if (dual && moved) for (const input of inputs) input.toggleAttribute("data-top", input === moved);
      root.style.setProperty("--range-from", dual ? low.value : high.min || "0");
      root.style.setProperty("--range-to", high.value);
      for (const input of inputs) input.setAttribute("aria-valuetext", read(input));
      if (!output) return;
      output.textContent = dual ? (root.dataset.between || "{from} {to}").replace("{from}", read(low)).replace("{to}", read(high)) : read(high);
    };
    for (const input of inputs) input.addEventListener("input", () => update(input));

    // The value at a point across the track, in the input's own steps (the browser snaps it).
    const valueAt = (input, x) => {
      const r = input.getBoundingClientRect();
      const thumb = parseFloat(getComputedStyle(root).getPropertyValue("--thumb-w")) || 0;
      let f = (x - r.left - thumb / 2) / Math.max(1, r.width - thumb);
      if (getComputedStyle(root).direction === "rtl") f = 1 - f;
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      return min + Math.min(1, Math.max(0, f)) * (max - min);
    };
    const moveTo = (input, value) => {
      if (input.disabled) return;
      input.value = String(value);
      update(input);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.focus();
    };
    if (dual && track) {
      track.addEventListener("pointerdown", (e) => {
        if (e.target !== track || e.button !== 0) return;
        const v = valueAt(high, e.clientX);
        const dl = Math.abs(v - Number(low.value));
        const dh = Math.abs(v - Number(high.value));
        const near = dl < dh || (dl === dh && v < Number(low.value)) ? low : high;
        e.preventDefault();
        moveTo(near, v);
      });
    }
    const ticks = [...root.querySelectorAll('[data-part="ticks"] > li')];
    ticks.forEach((tick, i) => {
      tick.addEventListener("click", () => {
        const min = Number(high.min || 0);
        const max = Number(high.max || 100);
        moveTo(high, min + (i / Math.max(1, ticks.length - 1)) * (max - min));
      });
    });
    update(null);
  }
}

// The color field is a real <input type="color"> (named, so a form posts it) with a <datalist> of suggested colors,
// so with no script the browser's own picker works and shows them. The script shows the code input beside the
// swatch and keeps the two in step: a color picked in the browser's picker writes its code (#RRGGBB); a code typed
// ("#1f4d3a", "1F4D3A" or "#1f4") moves the swatch as soon as it is a color and is written out in full when the
// input is left; a code that is not a color fails the input's pattern, so field-message shows its error on leaving.
// The datalist's colors become a row of paint chips, a WAI-ARIA radio group: one tab stop (the checked chip, or the
// first), Arrow Right and Arrow Down move to the next chip and check it, Arrow Left and Arrow Up to the previous
// (both wrap, mirrored right to left), Space checks the focused chip, a click checks it. The chip whose color is the
// value has aria-checked="true"; its paint name shows in the well after the code. The check pops in from the CSS
// (reduced motion: at once). The code input and the chips follow the swatch's disabled. The help in the markup says
// only what works with no script (the swatch); once the code input and the chips are shown, data-help-chart takes
// its place in field-message (as its data-help, so it comes back after an error too).
{
  const full = (text) => {
    let v = text.trim();
    if (!v.startsWith("#")) v = `#${v}`;
    if (/^#[0-9a-f]{3}$/i.test(v)) v = `#${[...v.slice(1)].map((c) => c + c).join("")}`;
    return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
  };
  const CHECK = '<svg data-part="check" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.2 8.4l3 3 6.6-6.8"/></svg>';

  for (const root of document.querySelectorAll('[data-element="color-field"]')) {
    const swatch = root.querySelector('input[data-part="swatch"]');
    const code = root.querySelector('input[data-part="input"]');
    const group = root.querySelector('[data-part="chips"]');
    const box = root.querySelector('[data-part="box"]');
    if (root.hasAttribute("data-lz-ready") || !swatch || !code || !box) continue;
    root.setAttribute("data-lz-ready", "");
    const paintName = document.createElement("span");
    paintName.setAttribute("data-part", "paint-name");
    paintName.setAttribute("aria-hidden", "true");
    box.append(paintName);

    const chips = [...(swatch.list?.options ?? [])]
      .filter((o) => full(o.value))
      .map((o) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.setAttribute("role", "radio");
        chip.setAttribute("data-part", "chip");
        chip.dataset.value = full(o.value);
        chip.dataset.name = o.label || o.value;
        chip.setAttribute("aria-label", chip.dataset.name);
        const paint = document.createElement("span");
        paint.setAttribute("data-part", "paint");
        paint.style.backgroundColor = chip.dataset.value;
        chip.append(paint);
        chip.insertAdjacentHTML("beforeend", CHECK);
        group?.append(chip);
        return chip;
      });

    const mark = () => {
      const on = chips.find((c) => c.dataset.value === swatch.value.toLowerCase()) ?? null;
      for (const c of chips) {
        c.setAttribute("aria-checked", String(c === on));
        c.tabIndex = c === (on ?? chips[0]) ? 0 : -1;
      }
      paintName.textContent = on ? on.dataset.name : "";
    };
    const tellCode = () => code.dispatchEvent(new Event("input", { bubbles: true }));
    const take = (value) => {
      swatch.value = value;
      code.value = value.toUpperCase();
      mark();
      tellCode();
      swatch.dispatchEvent(new Event("input", { bubbles: true }));
      swatch.dispatchEvent(new Event("change", { bubbles: true }));
    };

    swatch.addEventListener("input", (e) => {
      if (!e.isTrusted) return;
      code.value = swatch.value.toUpperCase();
      mark();
      tellCode();
    });
    code.addEventListener("input", (e) => {
      if (!e.isTrusted) return;
      const v = full(code.value);
      if (v && v !== swatch.value.toLowerCase()) {
        swatch.value = v;
        mark();
        swatch.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    // Leaving writes the code out in full (#RRGGBB); field-message checks it right after, on blur.
    code.addEventListener("change", () => {
      const v = full(code.value);
      if (v) code.value = v.toUpperCase();
    });
    group?.addEventListener("click", (e) => {
      const chip = e.target instanceof Element ? e.target.closest('[data-part="chip"]') : null;
      if (chip && !chip.disabled) take(chip.dataset.value);
    });
    group?.addEventListener("keydown", (e) => {
      const chip = e.target instanceof Element ? e.target.closest('[data-part="chip"]') : null;
      if (!chip) return;
      const at = chips.indexOf(chip);
      const ahead = getComputedStyle(root).direction === "rtl" ? -1 : 1;
      const step = { ArrowRight: ahead, ArrowDown: 1, ArrowLeft: -ahead, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        const to = chips[(at + step + chips.length) % chips.length];
        take(to.dataset.value);
        to.focus();
      } else if (e.key === " ") {
        e.preventDefault();
        take(chip.dataset.value);
      }
    });
    const sync = () => {
      code.disabled = swatch.disabled;
      for (const c of chips) c.disabled = swatch.disabled;
    };
    new MutationObserver(sync).observe(swatch, { attributes: true, attributeFilter: ["disabled"] });
    const message = root.querySelector('[data-element="field-message"]');
    const helpText = message?.querySelector(':scope > [data-part="text"]');
    if (root.dataset.helpChart && message && helpText) {
      message.dataset.help = root.dataset.helpChart;
      if (message.dataset.state === "help") helpText.textContent = root.dataset.helpChart;
    }
    code.value = swatch.value.toUpperCase();
    sync();
    mark();
  }
}

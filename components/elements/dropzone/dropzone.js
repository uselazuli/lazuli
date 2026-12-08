// The dropzone is a <label> around a real <input type="file" multiple>, so the keyboard path is the file input itself
// (Tab reaches it, Enter or Space opens the chooser) and with no script the native input shows in the zone under
// the plain heading (title-plain: a drop works on the native input alone, so it asks to choose). The
// script hides the native input over the whole zone (still focusable, still the click target), takes files dragged
// over the zone (data-state="over" while they are over it) or chosen, and keeps every file taken in the input's own
// list, so a form posts them all. A file whose type is not in accept or that is larger than data-max-mb is refused:
// the input reports the field message's error as its own validity and fires "invalid", so field-message shows it;
// the next file taken clears it. Each file taken gets a row in the list (a preview for an image, its name, its size
// in the page language, a remove key named "<data-remove> <name>"); a polite status says "<data-added> <names>" and
// "<data-removed> <name>". A new row springs in from 60% (--lz-ease-spring, --lz-dur-2), the rows after a removed
// one slide up (--lz-ease-in-out, --lz-dur-2). Under reduced motion and on the still look nothing moves.
{
  const still = () =>
    window.lazuliMotion
      ? window.lazuliMotion.prefersStill()
      : document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const token = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(token(el, name));
    return m ? parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1) : 0;
  };
  const play = (el, frames, duration, easing) => {
    for (const e of [easing, "ease-out"]) {
      try {
        return el.animate(frames, { duration, easing: e || "ease-out" });
      } catch {}
    }
    return null;
  };
  const accepts = (file, accept) => {
    const types = accept.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (types.length === 0) return true;
    const name = file.name.toLowerCase();
    const type = (file.type || "").toLowerCase();
    return types.some((t) => (t.startsWith(".") ? name.endsWith(t) : t.endsWith("/*") ? type.startsWith(t.slice(0, -1)) : type === t));
  };
  const SHEET = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/></svg>';
  const CROSS = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';

  for (const root of document.querySelectorAll('[data-element="dropzone"]')) {
    const input = root.querySelector('input[data-part="input"]');
    const zone = root.querySelector('[data-part="zone"]');
    const list = root.querySelector('[data-part="files"]');
    if (root.hasAttribute("data-lz-ready") || !input || !zone || !list) continue;
    let canSet = true;
    try {
      new DataTransfer();
    } catch {
      canSet = false;
    }
    if (!canSet) continue;
    root.setAttribute("data-lz-ready", "");
    root.setAttribute("data-empty", "");
    const status = root.querySelector('[data-part="status"]');
    const message = root.querySelector('[data-element="field-message"]');
    const words = (k) => root.dataset[k] ?? "";
    const lang = root.closest("[lang]")?.getAttribute("lang") || navigator.language;
    const measure = (bytes) => {
      const mb = bytes >= 1048576;
      try {
        return new Intl.NumberFormat(lang, { style: "unit", unit: mb ? "megabyte" : "kilobyte", maximumFractionDigits: mb ? 1 : 0 }).format(mb ? bytes / 1048576 : Math.max(1, bytes / 1024));
      } catch {
        return mb ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;
      }
    };
    const most = Number(root.dataset.maxMb) > 0 ? Number(root.dataset.maxMb) * 1048576 : Infinity;
    let kept = [];
    const say = (text) => {
      if (status) status.textContent = text;
    };
    const sync = () => {
      const data = new DataTransfer();
      for (const { file } of kept) data.items.add(file);
      input.files = data.files;
      root.toggleAttribute("data-empty", kept.length === 0);
    };
    const row = (file) => {
      const li = document.createElement("li");
      li.setAttribute("data-part", "file");
      let preview;
      if (/^image\//.test(file.type) && typeof URL.createObjectURL === "function") {
        preview = document.createElement("img");
        preview.alt = "";
        preview.src = URL.createObjectURL(file);
      } else {
        preview = document.createElement("span");
        preview.innerHTML = SHEET;
      }
      preview.setAttribute("data-part", "preview");
      const name = document.createElement("span");
      name.setAttribute("data-part", "file-name");
      name.textContent = file.name;
      const size = document.createElement("span");
      size.setAttribute("data-part", "file-size");
      size.textContent = measure(file.size);
      const key = document.createElement("button");
      key.type = "button";
      key.setAttribute("data-part", "remove");
      key.setAttribute("aria-label", `${words("remove")} ${file.name}`.trim());
      key.innerHTML = CROSS;
      key.disabled = input.disabled;
      li.append(preview, name, size, key);
      return li;
    };
    const add = (files) => {
      let refused = false;
      const taken = [];
      for (const file of files) {
        if (!accepts(file, input.accept || "") || file.size > most) {
          refused = true;
          continue;
        }
        if (kept.some((k) => k.file.name === file.name && k.file.size === file.size && k.file.lastModified === file.lastModified)) continue;
        const li = row(file);
        kept.push({ file, li });
        taken.push(file.name);
        list.append(li);
        const duration = ms(root, "--lz-dur-2");
        if (!still() && duration > 0 && li.animate) play(li, { scale: [0.6, 1], opacity: [0, 1] }, duration, token(root, "--lz-ease-spring"));
      }
      sync();
      if (taken.length > 0) say(`${words("added")} ${taken.join(", ")}`.trim());
      input.setCustomValidity(refused ? message?.dataset.error || " " : "");
      if (refused) input.dispatchEvent(new Event("invalid"));
      else input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const remove = (entry) => {
      const duration = ms(root, "--lz-dur-2");
      const moving = !still() && duration > 0 && typeof Element.prototype.animate === "function";
      const after = kept.slice(kept.indexOf(entry) + 1).map((k) => [k.li, k.li.getBoundingClientRect()]);
      kept = kept.filter((k) => k !== entry);
      const img = entry.li.querySelector("img");
      if (img) URL.revokeObjectURL(img.src);
      entry.li.remove();
      if (moving) {
        const easing = token(root, "--lz-ease-in-out");
        for (const [li, r] of after) {
          const dy = r.top - li.getBoundingClientRect().top;
          if (Math.abs(dy) > 0.5) play(li, { translate: [`0 ${dy}px`, "0 0"] }, duration, easing);
        }
      }
      sync();
      say(`${words("removed")} ${entry.file.name}`.trim());
      input.setCustomValidity("");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    };

    // Chosen in the browser's chooser: the input now holds only those; the files kept before are added back.
    input.addEventListener("change", () => add([...input.files]));
    list.addEventListener("click", (e) => {
      const key = e.target instanceof Element ? e.target.closest('[data-part="remove"]') : null;
      const entry = key && !key.disabled ? kept.find((k) => k.li.contains(key)) : null;
      if (entry) remove(entry);
    });
    const carries = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    zone.addEventListener("dragenter", (e) => {
      if (!carries(e) || input.disabled) return;
      e.preventDefault();
      root.setAttribute("data-state", "over");
    });
    zone.addEventListener("dragover", (e) => {
      if (!carries(e) || input.disabled) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      root.setAttribute("data-state", "over");
    });
    zone.addEventListener("dragleave", (e) => {
      if (e.relatedTarget instanceof Node && zone.contains(e.relatedTarget)) return;
      root.removeAttribute("data-state");
    });
    zone.addEventListener("drop", (e) => {
      root.removeAttribute("data-state");
      if (!carries(e) || input.disabled) return;
      e.preventDefault();
      add([...e.dataTransfer.files]);
    });
    // The remove keys follow the input's disabled.
    new MutationObserver(() => {
      for (const { li } of kept) li.querySelector('[data-part="remove"]').disabled = input.disabled;
    }).observe(input, { attributes: true, attributeFilter: ["disabled"] });
  }
}

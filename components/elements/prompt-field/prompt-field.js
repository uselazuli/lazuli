// The prompt field is a <form> posting to its action as multipart (method post, enctype multipart/form-data, so the
// attached files go with their contents, not just their names): a textarea, a real file input inside the attach key
// (the keyboard path: Tab reaches it, Enter or Space opens the chooser) and a submit key, so with no script the
// textarea is required, Enter adds a line and the send key submits (the key line in the markup, keys-touch, says so).
// The script disables the send key while there is neither text nor an attached file (data-empty on the root). With a
// fine pointer Enter sends through requestSubmit (the form's own submit and its listeners run), Shift+Enter adds a
// line, Enter while an input method is composing does nothing, and the key line becomes data-keys. On a coarse
// pointer (a touch screen, whose keyboard has no Shift+Enter) Enter adds a line, the send key sends and the key line
// stays keys-touch. Files chosen, dragged onto the well or pasted are kept in the file input's own list, so the form
// posts them; each shows as a chip above the text (its name, its size in
// the page language and a remove key named "<data-remove> <name>"); a polite status says "<data-added> <names>" and
// "<data-removed> <name>". A file whose type is not in accept is refused: the textarea reports the field message's
// error and fires "invalid", so field-message shows it; typing or the next file taken clears it. A form reset
// clears the chips. A new chip springs in from 60% (--lz-ease-spring, --lz-dur-2); under reduced motion and on the
// still look nothing moves.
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
  const accepts = (file, accept) => {
    const types = accept.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (types.length === 0) return true;
    const name = file.name.toLowerCase();
    const type = (file.type || "").toLowerCase();
    return types.some((t) => (t.startsWith(".") ? name.endsWith(t) : t.endsWith("/*") ? type.startsWith(t.slice(0, -1)) : type === t));
  };
  const CROSS = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';

  for (const root of document.querySelectorAll('[data-element="prompt-field"]')) {
    const text = root.querySelector('textarea[data-part="input"]');
    const send = root.querySelector('[data-part="send"]');
    if (root.hasAttribute("data-lz-ready") || !text || !send) continue;
    root.setAttribute("data-lz-ready", "");
    const file = root.querySelector('input[data-part="picker"]');
    const list = root.querySelector('[data-part="files"]');
    const box = root.querySelector('[data-part="box"]');
    const status = root.querySelector('[data-part="status"]');
    const message = root.querySelector('[data-element="field-message"]');
    const words = (k) => root.dataset[k] ?? "";
    const lang = root.closest("[lang]")?.getAttribute("lang") || navigator.language;
    let canKeep = !!(file && list);
    try {
      new DataTransfer();
    } catch {
      canKeep = false;
    }
    // The script decides when sending makes sense (a file alone may be sent), so the textarea no longer requires text.
    text.required = false;
    let kept = [];

    const say = (words) => {
      if (status) status.textContent = words;
    };
    const measure = (bytes) => {
      const mb = bytes >= 1048576;
      try {
        return new Intl.NumberFormat(lang, { style: "unit", unit: mb ? "megabyte" : "kilobyte", maximumFractionDigits: mb ? 1 : 0 }).format(mb ? bytes / 1048576 : Math.max(1, bytes / 1024));
      } catch {
        return mb ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;
      }
    };
    const empty = () => text.value.trim() === "" && kept.length === 0;
    const sync = () => {
      const off = text.disabled || text.readOnly;
      send.disabled = off || empty();
      if (file) file.disabled = off;
      for (const k of kept) k.li.querySelector('[data-part="remove"]').disabled = off;
      root.toggleAttribute("data-empty", empty());
    };
    const keep = () => {
      const data = new DataTransfer();
      for (const k of kept) data.items.add(k.file);
      file.files = data.files;
    };
    const chip = (f) => {
      const li = document.createElement("li");
      li.setAttribute("data-part", "file");
      const name = document.createElement("span");
      name.setAttribute("data-part", "file-name");
      name.textContent = f.name;
      const size = document.createElement("span");
      size.setAttribute("data-part", "file-size");
      size.textContent = measure(f.size);
      const key = document.createElement("button");
      key.type = "button";
      key.setAttribute("data-part", "remove");
      key.setAttribute("aria-label", `${words("remove")} ${f.name}`.trim());
      key.innerHTML = CROSS;
      li.append(name, size, key);
      return li;
    };
    const add = (files) => {
      if (!canKeep || text.disabled || text.readOnly) return;
      let refused = false;
      const taken = [];
      for (const f of files) {
        if (!accepts(f, file.accept || "")) {
          refused = true;
          continue;
        }
        if (kept.some((k) => k.file.name === f.name && k.file.size === f.size && k.file.lastModified === f.lastModified)) continue;
        const li = chip(f);
        kept.push({ file: f, li });
        taken.push(f.name);
        list.append(li);
        const duration = ms(root, "--lz-dur-2");
        if (!still() && duration > 0 && li.animate) {
          try {
            li.animate({ scale: [0.6, 1], opacity: [0, 1] }, { duration, easing: token(root, "--lz-ease-spring") || "ease-out" });
          } catch {}
        }
      }
      keep();
      sync();
      if (taken.length > 0) say(`${words("added")} ${taken.join(", ")}`.trim());
      text.setCustomValidity(refused ? message?.dataset.error || " " : "");
      if (refused) text.dispatchEvent(new Event("invalid"));
      else text.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const remove = (entry) => {
      kept = kept.filter((k) => k !== entry);
      entry.li.remove();
      keep();
      sync();
      say(`${words("removed")} ${entry.file.name}`.trim());
      text.setCustomValidity("");
      text.dispatchEvent(new Event("input", { bubbles: true }));
      text.focus();
    };

    const keyLine = root.querySelector('[data-part="keys"]');
    const touchWords = keyLine?.textContent ?? "";
    const coarse = matchMedia("(pointer: coarse)");
    const showKeys = () => {
      if (keyLine) keyLine.textContent = coarse.matches || !root.dataset.keys ? touchWords : root.dataset.keys;
    };
    coarse.addEventListener?.("change", showKeys);
    showKeys();
    text.addEventListener("keydown", (e) => {
      if (coarse.matches || e.key !== "Enter" || e.shiftKey || e.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if (!send.disabled) root.requestSubmit(send);
    });
    // Typing clears a refused file's error (field-message checks again on input while it shows one).
    text.addEventListener("input", (e) => {
      if (e.isTrusted) text.setCustomValidity("");
      sync();
    });
    file?.addEventListener("change", () => add([...file.files]));
    list?.addEventListener("click", (e) => {
      const key = e.target instanceof Element ? e.target.closest('[data-part="remove"]') : null;
      const entry = key && !key.disabled ? kept.find((k) => k.li.contains(key)) : null;
      if (entry) remove(entry);
    });
    const carries = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    box?.addEventListener("dragover", (e) => {
      if (!carries(e) || !canKeep) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      root.setAttribute("data-state", "over");
    });
    box?.addEventListener("dragleave", (e) => {
      if (!(e.relatedTarget instanceof Node && box.contains(e.relatedTarget))) root.removeAttribute("data-state");
    });
    box?.addEventListener("drop", (e) => {
      root.removeAttribute("data-state");
      if (!carries(e) || !canKeep) return;
      e.preventDefault();
      add([...e.dataTransfer.files]);
    });
    text.addEventListener("paste", (e) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length === 0 || !canKeep) return;
      e.preventDefault();
      add(files);
    });
    root.addEventListener("reset", () => {
      kept = [];
      list?.replaceChildren();
      setTimeout(sync);
    });
    new MutationObserver(sync).observe(text, { attributes: true, attributeFilter: ["disabled", "readonly"] });
    sync();
  }
}

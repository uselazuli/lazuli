// The tag input adds what was typed as a tag on Enter or a comma (a paste or a line with commas adds each part, and
// leaving the field adds what is left); each tag is a list item with its remove key and a hidden input named after
// data-name, so a form posts one value per tag. A tag already there (letter case aside) is not added again: it
// blinks once (data-state="again") and the status says so. Backspace in the empty input, or Arrow Left at its start,
// moves focus to the last remove key; Arrow Left and Arrow Right walk the keys, Arrow Right past the last returns to
// the input; Backspace or Delete on a key, or a click, removes its tag and gives focus back to the input. A polite
// status says "<data-added> <tag>" and "<data-removed> <tag>". With every tag removed, the input reports the field
// message's error as its own validity, so field-message marks the field invalid on blur; a new tag clears it. A new
// tag springs in from 60% (--lz-ease-spring, --lz-dur-2); the tags after a removed one slide into place
// (--lz-ease-in-out, --lz-dur-2). Under reduced motion and on the still look nothing moves.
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

  for (const root of document.querySelectorAll('[data-element="tag-input"]')) {
    const input = root.querySelector('input[data-part="input"]');
    const list = root.querySelector('[data-part="tags"]');
    if (root.hasAttribute("data-lz-ready") || !input || !list) continue;
    root.setAttribute("data-lz-ready", "");
    const status = root.querySelector('[data-part="status"]');
    const message = root.querySelector('[data-element="field-message"]');
    const words = (key) => root.dataset[key] ?? "";
    const tagsNow = () => [...list.querySelectorAll(':scope > [data-part="tag"]')];
    const keys = () => tagsNow().map((t) => t.querySelector('[data-part="remove"]')).filter(Boolean);
    const textOf = (tag) => tag.querySelector('[data-part="tag-text"]')?.textContent ?? "";
    let touched = false;

    const say = (text) => {
      if (status) status.textContent = text;
    };
    const validate = () => {
      const empty = tagsNow().length === 0 && touched;
      input.setCustomValidity(empty ? message?.dataset.error || words("error") || " " : "");
    };
    const sync = (disabled) => {
      for (const key of keys()) key.disabled = disabled;
      root.toggleAttribute("data-empty", tagsNow().length === 0);
    };
    // The tags after the one that leaves move from where they were.
    const slide = (mutate) => {
      const duration = ms(root, "--lz-dur-2");
      const moving = !still() && duration > 0 && typeof Element.prototype.animate === "function";
      const before = moving ? new Map(tagsNow().map((t) => [t, t.getBoundingClientRect()])) : null;
      mutate();
      if (!moving) return;
      const easing = token(root, "--lz-ease-in-out");
      for (const [t, r] of before) {
        if (!t.isConnected) continue;
        const n = t.getBoundingClientRect();
        const dx = r.left - n.left;
        const dy = r.top - n.top;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) play(t, { translate: [`${dx}px ${dy}px`, "0 0"] }, duration, easing);
      }
    };
    const make = (text) => {
      const tag = document.createElement("li");
      tag.setAttribute("data-part", "tag");
      const span = document.createElement("span");
      span.setAttribute("data-part", "tag-text");
      span.textContent = text;
      const key = document.createElement("button");
      key.type = "button";
      key.tabIndex = -1;
      key.setAttribute("data-part", "remove");
      key.setAttribute("aria-label", `${words("remove")} ${text}`.trim());
      // The cross of the first tag's key, or a drawn one when the field started empty.
      const cross = list.querySelector('[data-part="remove"] svg');
      if (cross) key.append(cross.cloneNode(true));
      else key.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
      tag.append(span, key);
      if (words("name")) {
        const value = document.createElement("input");
        value.type = "hidden";
        value.name = words("name");
        value.value = text;
        tag.append(value);
      }
      return tag;
    };
    const add = (raw) => {
      const text = raw.replace(/\s+/g, " ").trim();
      if (!text) return;
      const same = tagsNow().find((t) => textOf(t).toLowerCase() === text.toLowerCase());
      if (same) {
        same.setAttribute("data-state", "again");
        setTimeout(() => same.removeAttribute("data-state"), ms(root, "--lz-dur-3") || 0);
        say(`${words("again")} ${textOf(same)}`.trim());
        return false;
      }
      const tag = make(text);
      list.append(tag);
      const duration = ms(root, "--lz-dur-2");
      if (!still() && duration > 0 && tag.animate) play(tag, { scale: [0.6, 1], opacity: [0, 1] }, duration, token(root, "--lz-ease-spring"));
      say(`${words("added")} ${text}`.trim());
      return true;
    };
    // Adds every comma-separated part of the input; a part already there stays in the input.
    const commit = () => {
      const parts = input.value.split(",");
      const left = parts.filter((p) => add(p) === false);
      input.value = left.join(", ").trim();
      sync(input.disabled);
      validate();
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const remove = (tag) => {
      const text = textOf(tag);
      slide(() => tag.remove());
      touched = true;
      say(`${words("removed")} ${text}`.trim());
      sync(input.disabled);
      validate();
      input.focus();
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };

    input.addEventListener("keydown", (e) => {
      if (e.isComposing || input.readOnly) return;
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
      if (e.key === "Enter" || e.key === ",") {
        if (input.value.trim() === "") return;
        e.preventDefault();
        commit();
      } else if ((e.key === "Backspace" && input.value === "") || (e.key === "ArrowLeft" && atStart)) {
        const last = keys().at(-1);
        if (!last) return;
        e.preventDefault();
        last.focus();
      }
    });
    input.addEventListener("input", (e) => {
      if (e.isTrusted && input.value.includes(",")) commit();
    });
    // Leaving the field adds what is left; moving to a remove key (Arrow Left at the start) is not leaving, so the text
    // waits in the input until focus goes outside the field.
    const leave = (e) => {
      if (e.relatedTarget instanceof Node && root.contains(e.relatedTarget)) return;
      if (input.value.trim() !== "" && !input.readOnly) commit();
    };
    input.addEventListener("blur", leave);
    list.addEventListener("focusout", leave);
    list.addEventListener("keydown", (e) => {
      const key = e.target instanceof Element ? e.target.closest('[data-part="remove"]') : null;
      if (!key) return;
      const all = keys();
      const at = all.indexOf(key);
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        all[Math.max(0, at - 1)].focus();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (at === all.length - 1) input.focus();
        else all[at + 1].focus();
      } else if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        remove(key.closest('[data-part="tag"]'));
      } else if (e.key === "Escape") {
        e.preventDefault();
        input.focus();
      }
    });
    list.addEventListener("click", (e) => {
      const key = e.target instanceof Element ? e.target.closest('[data-part="remove"]') : null;
      if (key && !key.disabled) remove(key.closest('[data-part="tag"]'));
    });
    // A click on the well, between the tags, puts the caret in the input.
    root.querySelector('[data-part="box"]')?.addEventListener("mousedown", (e) => {
      if (e.target === e.currentTarget || e.target === list) {
        e.preventDefault();
        input.focus();
      }
    });
    // The keys follow the input's disabled and readonly.
    new MutationObserver(() => sync(input.disabled || input.readOnly)).observe(input, { attributes: true, attributeFilter: ["disabled", "readonly"] });
    sync(input.disabled || input.readOnly);
  }
}

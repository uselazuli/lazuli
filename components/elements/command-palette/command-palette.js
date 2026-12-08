// The command palette. With no script the trigger opens a modal dialog of plain links by the invoker command
// show-modal (where the browser has it), and the dialog closes on Escape, on a press on the backdrop and on its close
// button. The script makes the list the WAI-ARIA combobox inside a dialog: the search field takes role combobox with
// aria-autocomplete="list", aria-expanded="true" and aria-controls; the links become options of a grouped listbox
// (each group labelled by its name). Typing filters the options (the matching part in a mark; a group with no match
// is hidden), and the first match is active at once (aria-activedescendant and aria-selected), so Enter opens it.
// Arrow Down and Arrow Up move and wrap; Enter opens the active option; Escape clears the field, and closes the
// dialog when the field is empty; a press on an option opens it; the pointer over an option makes it active. Focus
// stays in the field. No match shows the data-empty words and says them; a filter that leaves options says how many
// a moment after the last key (data-count, "{n}"). The shortcut (Control+K, or Meta+K) opens and closes it from
// anywhere: it is read from the trigger's aria-keyshortcuts at each key press, so removing that attribute turns it
// off (WCAG 2.1.4). On Apple systems only Meta+K counts (there Control+K deletes to the line end in a field); the K
// is also read from its place on the keyboard, so a layout with no Latin K still has it. The keycaps (Cmd on Apple
// systems) and the key legend are shown here, as only the script makes them true. The sheet grows out of the trigger, as the dialog does, and focus goes back to where it was.
{
  const commands = typeof HTMLButtonElement !== "undefined" && "commandForElement" in HTMLButtonElement.prototype;
  const lightDismiss = typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype;
  const apple = /Mac|iPhone|iPad/i.test(navigator.userAgentData?.platform ?? navigator.platform ?? "");
  const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // How long the status waits after the last key before it says the count (our claim, as the combobox).
  const SETTLE = 400;
  let count = 0;

  for (const root of document.querySelectorAll('[data-element="command-palette"]')) {
    const trigger = root.querySelector(':scope > [data-part="trigger"]');
    const dialog = root.querySelector(":scope > dialog");
    const input = dialog?.querySelector('[data-part="input"]');
    const list = dialog?.querySelector('[data-part="list"]');
    if (root.hasAttribute("data-lz-ready") || !trigger || !dialog || !input || !list || typeof dialog.showModal !== "function") continue;
    root.setAttribute("data-lz-ready", "");
    const base = `${list.id || "lz-palette"}-${++count}`;
    const empty = dialog.querySelector('[data-part="empty"]');
    const status = dialog.querySelector('[data-part="status"]');
    const label = dialog.querySelector('[data-part="label"]');

    // The keycaps and the key legend, true from here on.
    const shortcut = trigger.querySelector('[data-part="shortcut"]');
    if (shortcut) {
      const first = shortcut.querySelector('[data-part="key"]');
      if (apple && first && shortcut.dataset.macKey) first.textContent = shortcut.dataset.macKey;
      shortcut.hidden = false;
    }
    const help = dialog.querySelector('[data-part="keys-help"]');
    if (help) help.hidden = false;
    const query = dialog.querySelector('[data-part="query"]');
    if (query) query.hidden = false;

    // The links become a grouped listbox.
    list.id ||= `${base}-list`;
    list.setAttribute("role", "listbox");
    if (label?.id) list.setAttribute("aria-labelledby", label.id);
    const groups = [...list.querySelectorAll('[data-part="group"]')];
    groups.forEach((g, i) => {
      g.setAttribute("role", "group");
      const name = g.querySelector('[data-part="group-label"]');
      if (name) {
        name.id ||= `${base}-group-${i}`;
        name.setAttribute("role", "presentation");
        g.setAttribute("aria-labelledby", name.id);
      }
      for (const el of g.querySelectorAll("ul, li")) el.setAttribute("role", "none");
    });
    const options = [...list.querySelectorAll('[data-part="option"]')].map((el, i) => {
      el.id ||= `${base}-option-${i}`;
      el.setAttribute("role", "option");
      el.setAttribute("aria-selected", "false");
      el.tabIndex = -1;
      const text = el.querySelector('[data-part="option-text"]');
      el.dataset.value = text?.textContent ?? el.textContent;
      if (root.dataset.enter) {
        const cap = document.createElement("kbd");
        cap.setAttribute("data-element", "kbd");
        cap.setAttribute("data-form", "keys");
        cap.setAttribute("data-part", "enter");
        cap.setAttribute("aria-hidden", "true");
        const key = document.createElement("kbd");
        key.setAttribute("data-part", "key");
        key.textContent = root.dataset.enter;
        cap.append(key);
        el.append(cap);
      }
      return { el, text };
    });
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", list.id);

    let active = null;
    let settle = 0;
    let back = null;
    const shown = () => options.filter((o) => !o.el.hidden);
    const setActive = (o) => {
      if (active) active.el.setAttribute("aria-selected", "false");
      active = o;
      if (o) {
        o.el.setAttribute("aria-selected", "true");
        input.setAttribute("aria-activedescendant", o.el.id);
        o.el.scrollIntoView({ block: "nearest" });
      } else input.removeAttribute("aria-activedescendant");
    };
    const paint = (o, q) => {
      if (!o.text) return;
      const value = o.el.dataset.value;
      const at = q ? fold(value).indexOf(fold(q)) : -1;
      if (at < 0) o.text.textContent = value;
      else {
        const mark = document.createElement("mark");
        mark.setAttribute("data-part", "match");
        mark.textContent = value.slice(at, at + q.length);
        o.text.replaceChildren(value.slice(0, at), mark, value.slice(at + q.length));
      }
    };
    const tell = (words) => {
      if (status && status.textContent !== words) status.textContent = words;
    };
    const filter = () => {
      const q = input.value.trim();
      for (const o of options) {
        const hit = q === "" || fold(o.el.dataset.value).includes(fold(q));
        o.el.hidden = !hit;
        o.el.parentElement.hidden = !hit;
        paint(o, hit ? q : "");
      }
      for (const g of groups) g.hidden = !g.querySelector('[role="option"]:not([hidden])');
      const seen = shown();
      if (empty) empty.hidden = seen.length > 0;
      root.toggleAttribute("data-empty-list", seen.length === 0);
      setActive(seen[0] ?? null);
      clearTimeout(settle);
      if (seen.length === 0) tell(empty?.textContent ?? "");
      else if (q === "" || !root.dataset.count) tell("");
      else {
        const words = root.dataset.count.replace("{n}", String(seen.length));
        settle = setTimeout(() => tell(words), SETTLE);
      }
    };
    const step = (dir) => {
      const seen = shown();
      if (seen.length === 0) return;
      const at = seen.indexOf(active);
      setActive(seen[at < 0 ? (dir > 0 ? 0 : seen.length - 1) : (at + dir + seen.length) % seen.length]);
    };

    // Where the trigger is, from the center of the view, so the sheet grows out of it and goes back into it.
    const measure = () => {
      const box = trigger.getBoundingClientRect();
      if (!box.width) return;
      dialog.style.setProperty("--palette-from-x", `${Math.round(box.left + box.width / 2 - innerWidth / 2)}px`);
      dialog.style.setProperty("--palette-from-y", `${Math.round(box.top + box.height / 2 - innerHeight / 3)}px`);
    };
    const show = () => {
      if (dialog.open) return;
      back = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : trigger;
      measure();
      input.value = "";
      filter();
      dialog.showModal();
      input.focus();
    };
    trigger.addEventListener("click", (e) => {
      if (commands) {
        // The command opens it; this only prepares the list and where it comes from.
        back = trigger;
        measure();
        input.value = "";
        filter();
      } else {
        e.preventDefault();
        show();
        back = trigger;
      }
    });
    dialog.addEventListener("beforetoggle", measure);
    dialog.addEventListener("toggle", (e) => {
      if (e.newState === "open") input.focus();
    });
    dialog.addEventListener("close", () => {
      clearTimeout(settle);
      const at = document.activeElement;
      if (!at || at === document.body || dialog.contains(at)) (back?.isConnected ? back : trigger).focus({ preventScroll: true });
    });
    if (!lightDismiss) {
      dialog.addEventListener("click", (e) => {
        if (e.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close();
      });
    }

    input.addEventListener("input", filter);
    input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        step(e.key === "ArrowDown" ? 1 : -1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        active?.el.click();
      } else if (e.key === "Escape" && input.value !== "") {
        e.preventDefault();
        input.value = "";
        filter();
      }
    });
    list.addEventListener("pointermove", (e) => {
      const el = e.target instanceof Element ? e.target.closest('[role="option"]') : null;
      const o = el && options.find((x) => x.el === el);
      if (o && o !== active) setActive(o);
    });
    list.addEventListener("mousedown", (e) => e.preventDefault());
    // A press on an option (or Enter) follows its link and closes the palette.
    list.addEventListener("click", (e) => {
      if (e.target instanceof Element && e.target.closest('[role="option"]')) dialog.close();
    });

    document.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || (e.key.toLowerCase() !== "k" && e.code !== "KeyK")) return;
      if (!e.ctrlKey && !e.metaKey) return;
      if (apple && !e.metaKey) return;
      const keys = (trigger.getAttribute("aria-keyshortcuts") ?? "").split(/\s+/);
      if (!keys.includes(e.ctrlKey ? "Control+K" : "Meta+K") || trigger.disabled || !trigger.isConnected) return;
      e.preventDefault();
      if (dialog.open) dialog.close();
      else show();
    });
  }
}

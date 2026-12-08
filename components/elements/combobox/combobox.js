// The combobox starts as a native <input list> with a <datalist>, so with no script the browser's own suggestions
// work. The script makes it the WAI-ARIA combobox with list autocomplete: the input takes role combobox,
// aria-autocomplete="list", aria-expanded and aria-controls, and the datalist's options become a listbox in a manual
// popover under the well (the datalist stays in the page, unlinked). Typing filters the options (the part that
// matches is wrapped in a mark; a value taken from the list shows them all again); Arrow Down opens the list on
// the first option and moves down, Arrow Up opens it on the last and moves up, both wrap; Alt+Arrow Down opens it with no option active; Enter takes the active option,
// Escape closes the list and, when it is closed, clears the field; Tab closes it; a click on an option takes it.
// Alt+Arrow Up closes the list; Arrow Left, Arrow Right, Home and End move the caret and leave no option active, so
// Enter never takes an option the person moved away from.
// Focus stays in the input: the active option is aria-activedescendant and aria-selected. The option that holds the
// value carries data-state="chosen". No match shows the data-empty words in the list and in a polite status; a
// typed filter that leaves options says how many in the status, a moment after the last key (data-count, "{n}" is
// the number). Where the popover API is missing the closed list is hidden; where CSS anchor positioning is missing,
// the script places the list under the well and follows it on scroll and resize, the gap taken from the CSS margin.
{
  const anchored = typeof CSS !== "undefined" && CSS.supports("anchor-name: --a");
  const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let count = 0;
  // How long the status waits after the last key before it says the count (our claim: long enough not to read each
  // letter's count, short enough to follow the typing).
  const SETTLE = 400;

  for (const root of document.querySelectorAll('[data-element="combobox"]')) {
    const input = root.querySelector('input[data-part="input"]');
    const box = root.querySelector('[data-part="box"]');
    const datalist = input?.list ?? null;
    if (root.hasAttribute("data-lz-ready") || !input || !box || !datalist) continue;
    root.setAttribute("data-lz-ready", "");
    const label = root.querySelector('[data-part="label"]');
    const status = root.querySelector('[data-part="status"]');
    const base = `${input.id || "lz-combobox"}-${++count}`;

    const popup = document.createElement("div");
    popup.setAttribute("data-part", "popup");
    const canPop = typeof popup.showPopover === "function";
    if (canPop) popup.popover = "manual";
    else popup.hidden = true;
    const list = document.createElement("div");
    list.id = `${base}-listbox`;
    list.setAttribute("role", "listbox");
    list.setAttribute("data-part", "list");
    if (label) {
      label.id ||= `${base}-label`;
      list.setAttribute("aria-labelledby", label.id);
    }
    const empty = document.createElement("p");
    empty.setAttribute("data-part", "empty");
    empty.textContent = root.dataset.empty ?? "";
    empty.hidden = true;
    popup.append(list, empty);
    box.after(popup);

    const options = [...datalist.options].map((o, i) => {
      const el = document.createElement("div");
      el.id = `${base}-option-${i}`;
      el.setAttribute("role", "option");
      el.setAttribute("aria-selected", "false");
      el.setAttribute("data-part", "option");
      el.dataset.value = o.value;
      el.textContent = o.value;
      list.append(el);
      return el;
    });
    input.removeAttribute("list");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", list.id);

    let active = null;
    let settle = 0;
    let quiet = false;
    // Typed: the text in the field came from the person's keys, so it filters; a value taken from the list does not.
    let typed = false;
    const shown = () => options.filter((o) => !o.hidden);
    const isOpen = () => input.getAttribute("aria-expanded") === "true";

    // The option text in one span, with the matching part in a mark.
    const paint = (el, q) => {
      const text = el.dataset.value;
      const at = q ? fold(text).indexOf(fold(q)) : -1;
      const span = document.createElement("span");
      span.setAttribute("data-part", "option-text");
      if (at < 0) span.textContent = text;
      else {
        const mark = document.createElement("mark");
        mark.setAttribute("data-part", "match");
        mark.textContent = text.slice(at, at + q.length);
        span.append(text.slice(0, at), mark, text.slice(at + q.length));
      }
      el.replaceChildren(span);
    };
    const setActive = (el) => {
      if (active) active.setAttribute("aria-selected", "false");
      active = el;
      if (el) {
        el.setAttribute("aria-selected", "true");
        input.setAttribute("aria-activedescendant", el.id);
        el.scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    };
    const filter = () => {
      const q = typed ? input.value.trim() : "";
      for (const o of options) {
        const hit = q === "" || fold(o.dataset.value).includes(fold(q));
        o.hidden = !hit;
        paint(o, hit ? q : "");
        if (o.dataset.value === input.value) o.setAttribute("data-state", "chosen");
        else o.removeAttribute("data-state");
      }
      const none = shown().length === 0;
      empty.hidden = !none;
      popup.toggleAttribute("data-empty", none);
      clearTimeout(settle);
      const tell = (words) => {
        if (status && status.textContent !== words) status.textContent = words;
      };
      if (none) tell(empty.textContent);
      else if (q === "" || !root.dataset.count) tell("");
      else {
        const words = root.dataset.count.replace("{n}", String(shown().length));
        settle = setTimeout(() => tell(words), SETTLE);
      }
      if (active?.hidden) setActive(null);
    };
    // Under the well, the gap being the popup's own block-start margin from the CSS (a token).
    const place = () => {
      if (anchored) return;
      const r = box.getBoundingClientRect();
      Object.assign(popup.style, { position: "fixed", inset: "auto", marginInline: "0", marginBlockEnd: "0", top: `${r.bottom}px`, left: `${r.left}px`, width: `${r.width}px` });
    };
    const follow = (on) => {
      if (anchored) return;
      const how = on ? "addEventListener" : "removeEventListener";
      window[how]("scroll", place, { capture: true, passive: true });
      window[how]("resize", place);
    };
    const open = () => {
      if (input.disabled || input.readOnly) return;
      filter();
      if (!isOpen()) {
        input.setAttribute("aria-expanded", "true");
        root.setAttribute("data-state", "open");
        place();
        follow(true);
        if (canPop && !popup.matches(":popover-open")) popup.showPopover();
        else if (!canPop) popup.hidden = false;
      }
    };
    const close = () => {
      setActive(null);
      clearTimeout(settle);
      if (!isOpen()) return;
      input.setAttribute("aria-expanded", "false");
      root.setAttribute("data-state", "closed");
      follow(false);
      if (canPop && popup.matches(":popover-open")) popup.hidePopover();
      else if (!canPop) popup.hidden = true;
    };
    const write = (value) => {
      quiet = true;
      typed = false;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      quiet = false;
    };
    const choose = (el) => {
      write(el.dataset.value);
      filter();
      close();
    };
    const step = (dir) => {
      const seen = shown();
      if (seen.length === 0) return;
      const at = seen.indexOf(active);
      const to = at < 0 ? (dir > 0 ? 0 : seen.length - 1) : (at + dir + seen.length) % seen.length;
      setActive(seen[to]);
    };

    input.addEventListener("input", () => {
      if (quiet) return;
      typed = true;
      open();
      setActive(null);
    });
    input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (e.altKey && e.key === "ArrowUp") {
          close();
          return;
        }
        const wasOpen = isOpen();
        open();
        if (e.altKey) return;
        if (!wasOpen) setActive(null);
        step(e.key === "ArrowDown" ? 1 : -1);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
        setActive(null);
      } else if (e.key === "Enter") {
        if (isOpen() && active) {
          e.preventDefault();
          choose(active);
        } else close();
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (isOpen()) close();
        else if (input.value !== "") write("");
      } else if (e.key === "Tab") close();
    });
    input.addEventListener("click", () => (isOpen() ? close() : open()));
    // The chevron and the rest of the well open the list too, and keep focus in the input.
    box.addEventListener("mousedown", (e) => {
      if (e.target === input || input.disabled || input.readOnly) return;
      e.preventDefault();
      input.focus();
      if (isOpen()) close();
      else open();
    });
    popup.addEventListener("mousedown", (e) => e.preventDefault());
    popup.addEventListener("click", (e) => {
      const el = e.target instanceof Element ? e.target.closest('[role="option"]') : null;
      if (el) choose(el);
    });
    input.addEventListener("blur", close);
  }
}

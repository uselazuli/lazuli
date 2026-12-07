// The date field is a real <input type="date">, so with no script the browser's own date entry and picker work.
// The script hides the browser's picker icon and shows the calendar key, which opens the WAI-ARIA date picker dialog
// (role dialog, aria-modal, labelled by the month heading) in a sheet under the well: the month heading, previous and
// next month keys, and a grid of days (weekday names and the first day of the week from the page language). In the
// grid, Arrow Left and Arrow Right move a day (mirrored right to left), Arrow Up and Arrow Down a week, Home and End
// to the first and last day of the week, Page Up and Page Down a month, Shift+Page Up and Shift+Page Down a year;
// Enter or Space takes the focused day, writes it into the input (input and change fire) and closes; Escape closes
// with no change; Tab and Shift+Tab cycle the month keys and the grid; a click outside closes. Focus returns to the
// calendar key. The chosen day has aria-selected, today aria-current="date", and a day before min, after max or on a
// closed weekday (data-closed, 0 Sunday to 6 Saturday) aria-disabled: it can be focused, never taken; typed, it
// makes the input invalid with the field message's error. The sheet drops in from the CSS; the days slide a short
// way in the direction of a month change (--lz-dur-2, --lz-ease-out). Under reduced motion and on the still look
// nothing moves. Where the popover API is missing the closed sheet is hidden; where anchor positioning is missing
// the script places it under the well and follows it on scroll and resize. data-empty on the root marks an empty date.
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
  const anchored = typeof CSS !== "undefined" && CSS.supports("anchor-name: --a");
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const addMonths = (d, n) => {
    const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
    return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
  };
  const chevron = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
  let count = 0;

  for (const root of document.querySelectorAll('[data-element="date-field"]')) {
    const input = root.querySelector('input[data-part="input"]');
    const box = root.querySelector('[data-part="box"]');
    const key = root.querySelector('[data-part="open"]');
    if (root.hasAttribute("data-lz-ready") || !input || !box || !key) continue;
    root.setAttribute("data-lz-ready", "");
    const message = root.querySelector('[data-element="field-message"]');
    const lang = root.closest("[lang]")?.getAttribute("lang") || navigator.language;
    const closed = (root.dataset.closed ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-6]$/.test(s)).map(Number);
    let first = 0;
    try {
      const locale = new Intl.Locale(lang);
      const info = locale.getWeekInfo?.() ?? locale.weekInfo;
      if (info?.firstDay) first = info.firstDay % 7;
    } catch {}
    const monthName = new Intl.DateTimeFormat(lang, { month: "long", year: "numeric" });
    const fullName = new Intl.DateTimeFormat(lang, { dateStyle: "full" });
    const dayLong = new Intl.DateTimeFormat(lang, { weekday: "long" });
    const dayShort = new Intl.DateTimeFormat(lang, { weekday: "short" });
    const base = `${input.id || "lz-date"}-${++count}`;
    const bounds = () => [parse(input.min), parse(input.max)];
    const off = (d) => {
      const [min, max] = bounds();
      return (min && d < min) || (max && d > max) || closed.includes(d.getDay());
    };
    const column = (d) => (d.getDay() - first + 7) % 7;

    // The dialog.
    const sheet = document.createElement("div");
    sheet.setAttribute("data-part", "calendar");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    const canPop = typeof sheet.showPopover === "function";
    if (canPop) sheet.popover = "manual";
    else sheet.hidden = true;
    const head = document.createElement("div");
    head.setAttribute("data-part", "head");
    const monthKey = (dir, label, path) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("data-part", "month-key");
      b.dataset.dir = String(dir);
      b.setAttribute("aria-label", label);
      b.innerHTML = chevron(path);
      return b;
    };
    const prev = monthKey(-1, root.dataset.previous ?? "", "M14.5 6.5 9 12l5.5 5.5");
    const next = monthKey(1, root.dataset.next ?? "", "M9.5 6.5 15 12l-5.5 5.5");
    const heading = document.createElement("h2");
    heading.id = `${base}-month`;
    heading.setAttribute("data-part", "month");
    heading.setAttribute("aria-live", "polite");
    head.append(prev, heading, next);
    sheet.setAttribute("aria-labelledby", heading.id);
    const grid = document.createElement("table");
    grid.setAttribute("role", "grid");
    grid.setAttribute("data-part", "days");
    grid.setAttribute("aria-labelledby", heading.id);
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (let i = 0; i < 7; i++) {
      // 4 January 1970 was a Sunday.
      const d = new Date(1970, 0, 4 + ((first + i) % 7));
      const th = document.createElement("th");
      th.scope = "col";
      th.abbr = dayLong.format(d);
      th.textContent = dayShort.format(d);
      headRow.append(th);
    }
    thead.append(headRow);
    let body = document.createElement("tbody");
    grid.append(thead, body);
    sheet.append(head, grid);
    root.append(sheet);

    let focusDay = null;
    let shown = null;
    const cellOf = (d) => body.querySelector(`[data-date="${iso(d)}"]`);
    const render = (dir) => {
      const start = new Date(focusDay.getFullYear(), focusDay.getMonth(), 1);
      shown = start;
      heading.textContent = monthName.format(start);
      const today = iso(new Date());
      const chosen = input.value;
      const fresh = document.createElement("tbody");
      const lead = column(start);
      const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
      let row = null;
      for (let i = 0; i < Math.ceil((lead + days) / 7) * 7; i++) {
        if (i % 7 === 0) fresh.append((row = document.createElement("tr")));
        const td = document.createElement("td");
        const n = i - lead + 1;
        if (n >= 1 && n <= days) {
          const d = new Date(start.getFullYear(), start.getMonth(), n);
          td.dataset.date = iso(d);
          td.tabIndex = -1;
          td.textContent = String(n);
          td.setAttribute("aria-label", fullName.format(d));
          if (td.dataset.date === chosen) td.setAttribute("aria-selected", "true");
          if (td.dataset.date === today) td.setAttribute("aria-current", "date");
          if (off(d)) td.setAttribute("aria-disabled", "true");
        }
        row.append(td);
      }
      body.replaceWith(fresh);
      body = fresh;
      const duration = ms(root, "--lz-dur-2");
      if (dir && !still() && duration > 0 && typeof body.animate === "function") {
        const rtl = getComputedStyle(root).direction === "rtl" ? -1 : 1;
        try {
          body.animate({ translate: [`${dir * rtl * 0.75}em 0`, "0 0"], opacity: [0.35, 1] }, { duration, easing: token(root, "--lz-ease-out") || "ease-out" });
        } catch {}
      }
    };
    const focusOn = (d, keep) => {
      const moved = shown && (d.getFullYear() !== shown.getFullYear() || d.getMonth() !== shown.getMonth());
      const dir = moved ? (d > shown ? 1 : -1) : 0;
      focusDay = d;
      if (!shown || moved) render(dir);
      for (const td of body.querySelectorAll("td[data-date]")) td.tabIndex = -1;
      const cell = cellOf(d);
      if (cell) {
        cell.tabIndex = 0;
        if (!keep) cell.focus();
      }
    };

    const isOpen = () => root.getAttribute("data-state") === "open";
    const place = () => {
      if (anchored) return;
      const r = box.getBoundingClientRect();
      const rtl = getComputedStyle(root).direction === "rtl";
      Object.assign(sheet.style, { position: "fixed", inset: "auto", marginInline: "0", marginBlockEnd: "0", top: `${r.bottom}px`, left: rtl ? "auto" : `${r.left}px`, right: rtl ? `${innerWidth - r.right}px` : "auto" });
    };
    const outside = (e) => {
      if (!(e.target instanceof Node) || sheet.contains(e.target) || key.contains(e.target)) return;
      close(false);
    };
    const follow = (on) => {
      const how = on ? "addEventListener" : "removeEventListener";
      document[how]("pointerdown", outside, true);
      if (anchored) return;
      window[how]("scroll", place, { capture: true, passive: true });
      window[how]("resize", place);
    };
    const open = () => {
      if (input.disabled || input.readOnly || isOpen()) return;
      const [min, max] = bounds();
      let d = parse(input.value) ?? new Date();
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      if (min && d < min) d = min;
      if (max && d > max) d = max;
      shown = null;
      root.setAttribute("data-state", "open");
      key.setAttribute("aria-expanded", "true");
      focusOn(d, true);
      place();
      follow(true);
      if (canPop) sheet.showPopover();
      else sheet.hidden = false;
      cellOf(d)?.focus();
    };
    function close(restore = true) {
      if (!isOpen()) return;
      root.setAttribute("data-state", "closed");
      key.setAttribute("aria-expanded", "false");
      follow(false);
      if (canPop && sheet.matches(":popover-open")) sheet.hidePopover();
      else if (!canPop) sheet.hidden = true;
      if (restore) key.focus();
    }
    const take = (d) => {
      if (off(d)) return;
      input.value = iso(d);
      input.setCustomValidity("");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      close();
    };

    key.addEventListener("click", () => (isOpen() ? close() : open()));
    for (const b of [prev, next]) {
      b.addEventListener("click", () => {
        focusOn(addMonths(focusDay, Number(b.dataset.dir)), true);
      });
    }
    grid.addEventListener("click", (e) => {
      const td = e.target instanceof Element ? e.target.closest("td[data-date]") : null;
      if (td) take(parse(td.dataset.date));
    });
    grid.addEventListener("keydown", (e) => {
      const td = e.target instanceof Element ? e.target.closest("td[data-date]") : null;
      if (!td || e.altKey || e.ctrlKey || e.metaKey) return;
      const d = parse(td.dataset.date);
      const ahead = getComputedStyle(root).direction === "rtl" ? -1 : 1;
      const to = {
        ArrowRight: () => addDays(d, ahead),
        ArrowLeft: () => addDays(d, -ahead),
        ArrowDown: () => addDays(d, 7),
        ArrowUp: () => addDays(d, -7),
        Home: () => addDays(d, -column(d)),
        End: () => addDays(d, 6 - column(d)),
        PageUp: () => addMonths(d, e.shiftKey ? -12 : -1),
        PageDown: () => addMonths(d, e.shiftKey ? 12 : 1),
      }[e.key];
      if (to) {
        e.preventDefault();
        focusOn(to());
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        take(d);
      }
    });
    sheet.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === "Tab") {
        const stops = [prev, next, body.querySelector('td[tabindex="0"]')].filter(Boolean);
        const at = stops.indexOf(document.activeElement);
        e.preventDefault();
        stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
      }
    });

    // A typed day on a closed weekday is invalid, with the field message's error. data-empty marks an empty date.
    // Heard on the way down, so the validity is right before field-message checks it on the same input.
    const empty = () => root.toggleAttribute("data-empty", input.value === "");
    root.addEventListener(
      "input",
      (e) => {
        if (e.target !== input) return;
        const d = parse(input.value);
        input.setCustomValidity(d && closed.includes(d.getDay()) ? message?.dataset.error || " " : "");
        empty();
      },
      true,
    );
    input.addEventListener("change", empty);
    empty();
    // The key follows the input's disabled and readonly.
    const sync = () => {
      key.disabled = input.disabled || input.readOnly;
      if (key.disabled) close(false);
    };
    new MutationObserver(sync).observe(input, { attributes: true, attributeFilter: ["disabled", "readonly"] });
    sync();
  }
}

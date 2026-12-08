// Table: the sortable table of the WAI-ARIA practices. Each column head marked data-sort gets a button holding its
// words and a sort mark; a click (or Enter or Space on the focused button) orders the rows by that column, rising the
// first time and reversing on each choice after. The head that orders the rows carries aria-sort (ascending or
// descending) and no other head does (a head the markup marks aria-sort="none" loses it); the cells of that column get
// data-sorted, which the CSS reads. The button of that head ends its name with the order's word (the root's
// data-sort-rising or data-sort-falling, in a part read only by assistive tech), and after each sort a polite status
// line in the root says what happened, from the root's data-sort-status ({column} and {order} filled in).
// A cell sorts by its data-value when it has one (an ISO date, a plain amount), otherwise by its words; two numbers
// compare as numbers, words by the page's language with digits read as numbers. Rows that tie keep their order.
// The rows slide from where they were to where they land, timed by --lz-dur-2 and --lz-ease-in-out (the runtime's
// flip would lift them into a view transition, drawn above the scrolling box's clip); under reduced motion or the
// still look they land at once and the body fades back from half opacity over --lz-dur-1. While they slide the root
// carries data-moving and the rows that rise carry data-front: the CSS makes the cells opaque and lifts those rows,
// so a row in front hides the one it passes.
// The caption's data-sort-note is read out after the caption once the heads are buttons. With no script the heads
// stay words and the rows keep the order the markup gives them.
// The plain form is a table that only shows, and add writes no script for it; on a page that loads this script for
// another table, the script leaves it as the markup gives it (no buttons, no status, no note). Its box is a tab stop
// in the markup, so a keyboard reaches what it scrolls with no script at all.
// The scrolling box of the other forms is a named region; it stays in the tab order only while it has something to
// scroll. Its --table-top says how much of the caption shows at its top, so the fade of a cut-off end starts below
// the caption.
{
  const REDUCE = "(prefers-reduced-motion: reduce)";
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (matchMedia(REDUCE).matches || document.documentElement.getAttribute("data-lz-motion") === "still");
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? Math.max(0, parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1)) : 0;
  };
  const curve = (el, name) => getComputedStyle(el).getPropertyValue(name).trim() || "ease-in-out";
  const NS = "http://www.w3.org/2000/svg";

  // The region is a tab stop only while it scrolls, so a keyboard can reach the rows out of view. data-more on the
  // root names the inline end (start, end or both) with columns out of view, and the CSS fades that end. Every table
  // gets it, sortable or not.
  const fit = (root, table) => {
    const scroll = root.querySelector(':scope > [data-part="scroll"]');
    if (!scroll) return;
    const reach = () => {
      const scrolls = scroll.scrollWidth > scroll.clientWidth + 1 || scroll.scrollHeight > scroll.clientHeight + 1;
      if (scrolls) scroll.tabIndex = 0;
      else scroll.removeAttribute("tabindex");
      const left = Math.abs(scroll.scrollLeft);
      const ends = [];
      if (left > 1) ends.push("start");
      if (left + scroll.clientWidth < scroll.scrollWidth - 1) ends.push("end");
      root.setAttribute("data-more", ends.join(" "));
      scroll.style.setProperty("--table-top", `${Math.max(0, (table.caption?.offsetHeight ?? 0) - scroll.scrollTop)}px`);
    };
    scroll.addEventListener("scroll", reach, { passive: true });
    new ResizeObserver(reach).observe(scroll);
    new ResizeObserver(reach).observe(table);
    reach();
  };

  for (const root of document.querySelectorAll('[data-element="table"]')) {
    if (root.hasAttribute("data-lz-ready") || root.dataset.form === "plain") continue;
    const table = root.querySelector("table");
    const body = table?.tBodies[0];
    const heads = table ? [...table.querySelectorAll("thead th[data-sort]")] : [];
    if (!table) continue;
    if (!body || heads.length === 0) {
      fit(root, table);
      root.setAttribute("data-lz-ready", "");
      continue;
    }
    const collator = new Intl.Collator(document.documentElement.lang || undefined, { numeric: true, sensitivity: "base" });
    const key = (cell) => (cell?.dataset.value ?? cell?.textContent ?? "").trim();
    const compare = (a, b) => {
      const x = Number(a);
      const y = Number(b);
      return a !== "" && b !== "" && Number.isFinite(x) && Number.isFinite(y) ? x - y : collator.compare(a, b);
    };

    const sorted = (h) => /^(ascending|descending)$/.test(h.getAttribute("aria-sort") ?? "");
    for (const h of heads) if (!sorted(h)) h.removeAttribute("aria-sort");
    const word = (dir) => root.dataset[dir === "ascending" ? "sortRising" : "sortFalling"] ?? "";
    const status = document.createElement("p");
    status.setAttribute("data-part", "sort-status");
    status.setAttribute("role", "status");
    root.append(status);

    const caption = table.caption;
    if (caption?.dataset.sortNote) {
      const note = document.createElement("span");
      note.setAttribute("data-part", "sort-note");
      note.textContent = ` ${caption.dataset.sortNote}`;
      caption.append(note);
    }

    const mark = () => {
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("data-part", "sort-mark");
      svg.setAttribute("viewBox", "0 0 12 16");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("focusable", "false");
      for (const [part, d] of [["rise", "M3 6.5L6 3.5L9 6.5"], ["fall", "M3 9.5L6 12.5L9 9.5"]]) {
        const p = document.createElementNS(NS, "path");
        p.setAttribute("data-part", part);
        p.setAttribute("d", d);
        svg.append(p);
      }
      return svg;
    };

    // Puts the order's word in the button of the ordering head, and marks the cells of its column for the CSS to tint.
    const markColumn = () => {
      for (const h of heads) {
        const state = h.querySelector('[data-part="sort-state"]');
        const w = sorted(h) ? word(h.getAttribute("aria-sort")) : "";
        if (state) state.textContent = w ? ` ${w}` : "";
      }
      const on = heads.find(sorted);
      for (const row of table.rows) {
        for (const cell of row.cells) cell.toggleAttribute("data-sorted", !!on && cell.cellIndex === on.cellIndex);
      }
    };

    const order = (th, dir) => {
      const i = th.cellIndex;
      const rows = [...body.rows].map((row, n) => ({ row, n, k: key(row.cells[i]) }));
      rows.sort((a, b) => (dir === "ascending" ? 1 : -1) * compare(a.k, b.k) || a.n - b.n);
      return rows.map((r) => r.row);
    };

    let moving = 0;
    const sort = (th) => {
      const dir = th.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending";
      const before = new Map([...body.rows].map((r) => [r, r.getBoundingClientRect().top]));
      for (const r of body.rows) for (const a of r.getAnimations()) if (a.id === "lz-sort") a.cancel();
      for (const h of heads) if (h !== th) h.removeAttribute("aria-sort");
      th.setAttribute("aria-sort", dir);
      body.append(...order(th, dir));
      markColumn();
      const column = (th.querySelector('[data-part="head-label"]')?.textContent ?? "").trim();
      status.textContent = (root.dataset.sortStatus ?? "").replace(/\{(column|order)\}/g, (m, k) => (k === "column" ? column : word(dir)));
      if (still()) {
        const a = body.animate?.({ opacity: [0.5, 1] }, { duration: ms(root, "--lz-dur-1"), easing: curve(root, "--lz-ease-out") });
        if (a) a.id = "lz-sort";
        return;
      }
      const duration = ms(root, "--lz-dur-2");
      if (duration === 0) return;
      const easing = curve(root, "--lz-ease-in-out");
      const moves = [];
      for (const r of body.rows) {
        const dy = before.get(r) - r.getBoundingClientRect().top;
        r.toggleAttribute("data-front", dy > 0);
        if (Math.abs(dy) < 0.5) continue;
        const a = r.animate({ translate: [`0 ${dy}px`, "0 0"] }, { duration, easing });
        a.id = "lz-sort";
        moves.push(a.finished.catch(() => {}));
      }
      // While rows pass over each other their cells are opaque, so the one in front hides the one behind.
      const run = ++moving;
      root.setAttribute("data-moving", "");
      Promise.all(moves).then(() => {
        if (run !== moving) return;
        root.removeAttribute("data-moving");
        for (const r of body.rows) r.removeAttribute("data-front");
      });
    };

    for (const th of heads) {
      const button = document.createElement("button");
      button.type = "button";
      const label = document.createElement("span");
      label.setAttribute("data-part", "head-label");
      label.append(...th.childNodes);
      const state = document.createElement("span");
      state.setAttribute("data-part", "sort-state");
      button.append(label, state, mark());
      th.append(button);
      button.addEventListener("click", () => sort(th));
    }
    markColumn();

    fit(root, table);
    root.setAttribute("data-lz-ready", "");
  }
}

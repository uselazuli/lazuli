// Filter list: a list a person narrows by typing. The script shows the field (the markup keeps it hidden, since with
// no script it could not filter and the whole list shows); each input hides the items that do not hold every word
// typed, read from the item's visible text with case and accents folded (so "cafe" finds "Café" and "RACÉR" finds
// "racer"). The count line says at once how many show, from the root's data-count ({n} the items shown, {total} all
// of them); with the field empty it goes back to the words the markup gave it. A polite status line says the same a
// moment after the last key, so a screen reader hears the count once rather than for every letter; with no match it
// says the empty line's words, and the root carries data-state="empty" while the empty line shows.
// Escape in a field that holds text clears it and keeps the focus there; in an empty field it is left to the page.
// The words found are marked through the CSS highlight API (the "lz-filter" highlight) where the browser has it.
// An item that comes back fades in over --lz-dur-1 with --lz-ease-out; under reduced motion or the still look it is
// whole at once.
{
  const REDUCE = "(prefers-reduced-motion: reduce)";
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (matchMedia(REDUCE).matches || document.documentElement.getAttribute("data-lz-motion") === "still");
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? Math.max(0, parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1)) : 0;
  };
  const curve = (el, name) => getComputedStyle(el).getPropertyValue(name).trim() || "ease-out";
  const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  // How long the status waits after the last key before it says the count (our claim: long enough not to read each
  // letter's count, short enough to follow the typing).
  const SETTLE = 400;
  const marks = typeof Highlight === "function" && typeof CSS !== "undefined" && CSS.highlights ? new Highlight() : null;
  if (marks && !CSS.highlights.has("lz-filter")) CSS.highlights.set("lz-filter", marks);
  const shared = marks ? CSS.highlights.get("lz-filter") : null;

  // The text nodes of an item, each with its folded text and, per folded character, where it starts and ends in the
  // node's own text, so a word found in the folded text maps back to a range of what shows.
  const read = (li) => {
    const nodes = [];
    const walk = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      let folded = "";
      const from = [];
      const to = [];
      let i = 0;
      for (const ch of node.data) {
        const f = fold(ch);
        for (let k = 0; k < f.length; k += 1) {
          from.push(i);
          to.push(i + ch.length);
        }
        folded += f;
        i += ch.length;
      }
      nodes.push({ node, folded, from, to });
    }
    return { li, nodes, text: nodes.map((n) => n.folded).join(" ") };
  };

  for (const root of document.querySelectorAll('[data-element="filter-list"]:not([data-lz-ready])')) {
    const field = root.querySelector(':scope > [data-part="field"]');
    const input = field?.querySelector('input[data-part="input"]');
    const list = root.querySelector(':scope > [data-part="list"]');
    if (!input || !list) continue;
    const count = root.querySelector(':scope > [data-part="count"]');
    const status = root.querySelector(':scope > [data-part="status"]');
    const empty = root.querySelector(':scope > [data-part="empty"]');
    const items = [...list.children].filter((el) => el.tagName === "LI").map(read);
    const all = count?.textContent ?? "";
    let ranges = [];
    let timer = 0;

    const apply = () => {
      const words = fold(input.value).split(/\s+/).filter(Boolean);
      for (const r of ranges) shared?.delete(r);
      ranges = [];
      let n = 0;
      for (const item of items) {
        const hit = words.every((w) => item.text.includes(w));
        if (hit) n += 1;
        if (hit && item.li.hidden && !still()) {
          item.li.animate({ opacity: [0, 1] }, { duration: ms(root, "--lz-dur-1"), easing: curve(root, "--lz-ease-out") });
        }
        item.li.hidden = !hit;
        if (!hit || !shared) continue;
        for (const { node, folded, from, to } of item.nodes) {
          for (const w of words) {
            for (let at = folded.indexOf(w); at !== -1; at = folded.indexOf(w, at + w.length)) {
              const r = new Range();
              r.setStart(node, from[at]);
              r.setEnd(node, to[at + w.length - 1]);
              ranges.push(r);
              shared.add(r);
            }
          }
        }
      }
      const none = n === 0;
      if (empty) empty.hidden = !none;
      if (none) root.setAttribute("data-state", "empty");
      else root.removeAttribute("data-state");
      const said = words.length === 0 ? all : (root.dataset.count ?? "").replace(/\{(n|total)\}/g, (m, k) => String(k === "n" ? n : items.length));
      if (count) count.textContent = said;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (status) status.textContent = none && empty ? empty.textContent : said;
      }, SETTLE);
    };

    input.addEventListener("input", apply);
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.isComposing || input.value === "") return;
      e.preventDefault();
      input.value = "";
      apply();
    });
    field.hidden = false;
    if (input.value !== "") apply();
    root.setAttribute("data-lz-ready", "");
  }
}

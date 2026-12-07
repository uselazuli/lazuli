// The lightbox. With no script each thumbnail is a link to its picture. The script opens the pictures in a modal
// viewer instead (a native <dialog>: the page behind is inert, Escape closes it, focus stays inside): the picture of
// the thumbnail that was pressed, its words, the place in the set ("{n} of {total}" from data-counter, said with the
// picture's text in a polite status) and a tick for each picture, the current one marked. Arrow Right and Arrow Left
// move to the next and the previous picture (mirrored in right-to-left) and wrap, Home and End jump to the first and
// the last, the previous and next buttons do the same, and a press on the ground around the picture closes it, as
// the close button does. When it closes, focus goes back to the thumbnail of the picture shown last, with no scroll.
// Motion: the picture grows out of its thumbnail and goes back into it, and a move slides the next picture in from
// the side it comes from while it fades in; the timing is the CSS transition's (tokens). Under reduced motion or the
// still look the picture only fades in, and nothing travels.
{
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ??
    (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  for (const root of document.querySelectorAll('[data-element="lightbox"]')) {
    const thumbs = [...root.querySelectorAll('[data-part="thumb"]')];
    const dialog = root.querySelector(":scope > dialog");
    const picture = dialog?.querySelector('[data-part="picture"]');
    if (root.hasAttribute("data-lz-ready") || thumbs.length === 0 || !dialog || !picture || typeof dialog.showModal !== "function") continue;
    root.setAttribute("data-lz-ready", "");
    const figure = dialog.querySelector('[data-part="figure"]');
    const caption = dialog.querySelector('[data-part="viewer-caption"]');
    const counter = dialog.querySelector('[data-part="counter"]');
    const status = dialog.querySelector('[data-part="status"]');
    const ticks = dialog.querySelector('[data-part="ticks"]');
    const previous = dialog.querySelector('[data-part="previous"]');
    const next = dialog.querySelector('[data-part="next"]');
    const format = root.dataset.counter || "{n} / {total}";
    const marks = thumbs.map(() => {
      const tick = document.createElement("span");
      tick.setAttribute("data-part", "tick");
      ticks?.append(tick);
      return tick;
    });
    for (const thumb of thumbs) thumb.setAttribute("aria-haspopup", "dialog");
    let index = 0;

    const imageOf = (i) => thumbs[i].querySelector("img");
    const set = (i) => {
      index = (i + thumbs.length) % thumbs.length;
      root.dataset.index = String(index);
      const img = imageOf(index);
      picture.src = thumbs[index].getAttribute("href");
      picture.alt = img?.alt ?? "";
      const words = thumbs[index].closest("figure")?.querySelector("figcaption")?.textContent ?? "";
      if (caption) caption.textContent = words;
      const place = format.replace("{n}", String(index + 1)).replace("{total}", String(thumbs.length));
      if (counter) counter.textContent = place;
      marks.forEach((m, at) => (at === index ? m.setAttribute("data-state", "current") : m.removeAttribute("data-state")));
      if (status) status.textContent = `${place}: ${picture.alt}`;
    };
    // Sets a starting state with no transition, then lets the CSS transition carry the picture to its rest.
    const from = (start) => {
      picture.style.transition = "none";
      picture.style.translate = start.translate ?? "";
      picture.style.scale = start.scale ?? "";
      picture.style.opacity = start.opacity ?? "";
      getComputedStyle(picture).opacity;
      for (const p of ["transition", "translate", "scale", "opacity"]) picture.style.removeProperty(p);
    };
    // Where the thumbnail is, as a move and a scale of the drawn picture (object-fit: contain in its box).
    const toThumb = () => {
      const img = imageOf(index);
      const t = img?.getBoundingClientRect();
      const box = picture.getBoundingClientRect();
      if (!t?.width || !box.width) return null;
      const ratio = (img.naturalWidth || Number(img.getAttribute("width")) || 4) / (img.naturalHeight || Number(img.getAttribute("height")) || 3);
      const w = Math.min(box.width, box.height * ratio);
      const dx = t.left + t.width / 2 - (box.left + box.width / 2);
      const dy = t.top + t.height / 2 - (box.top + box.height / 2);
      return { translate: `${Math.round(dx)}px ${Math.round(dy)}px`, scale: String(Math.max(0.05, t.width / w)) };
    };
    const open = (i) => {
      set(i);
      if (!dialog.open) dialog.showModal();
      if (still()) from({ opacity: "0" });
      else from(toThumb() ?? { opacity: "0" });
    };
    const move = (dir) => {
      set(index + dir);
      const rtl = getComputedStyle(root).direction === "rtl";
      if (still()) from({ opacity: "0" });
      else from({ translate: `${dir * (rtl ? -6 : 6)}% 0px`, opacity: "0" });
    };

    thumbs.forEach((thumb, i) =>
      thumb.addEventListener("click", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open(i);
      }),
    );
    previous?.addEventListener("click", () => move(-1));
    next?.addEventListener("click", () => move(1));
    dialog.addEventListener("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const rtl = getComputedStyle(root).direction === "rtl";
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        move((e.key === "ArrowRight") !== rtl ? 1 : -1);
      } else if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        move(e.key === "Home" ? -index : thumbs.length - 1 - index);
      }
    });
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog || e.target === figure) dialog.close();
    });
    dialog.addEventListener("close", () => {
      // The picture goes back into its thumbnail while the viewer fades.
      const back = still() ? null : toThumb();
      if (back) Object.assign(picture.style, back);
      thumbs[index].focus({ preventScroll: true });
    });
  }
}

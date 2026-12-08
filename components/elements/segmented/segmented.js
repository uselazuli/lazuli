// The segmented control is a native radio group, so the browser gives it the keys of the WAI-ARIA radio group
// pattern: Tab reaches the chosen option, the arrow keys move and choose (and wrap). This only slides the plate:
// it holds the plate's column in --seg-at on the track (an inline value, so the CSS that places it with no script
// no longer moves it at once), and on each change moves it through lazuliMotion.flip, which takes the look's
// duration and curve and turns the slide into a short fade under reduced motion and on the still look.
// The text on the plate is a paper copy of the labels (aria-hidden, inert) laid over them: at rest it shows only the
// chosen one; during a slide it shows all of them, clipped to the plate's box on the plate's own animation, so text
// on the plate is always paper and text off it always ink. With no runtime the plate and the copy move at once.
{
  const still = () =>
    window.lazuliMotion
      ? window.lazuliMotion.prefersStill()
      : document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const root of document.querySelectorAll('[data-element="segmented"]')) {
    const track = root.querySelector(':scope > [data-part="track"]');
    const thumb = track?.querySelector(':scope > [data-part="thumb"]');
    if (root.hasAttribute("data-lz-ready") || !track || !thumb) continue;
    root.setAttribute("data-lz-ready", "");
    const labels = [...track.querySelectorAll(":scope > label")];
    const paper = document.createElement("span");
    paper.setAttribute("data-part", "paper");
    paper.setAttribute("aria-hidden", "true");
    paper.inert = true;
    paper.style.setProperty("--seg-n", String(labels.length));
    const copies = labels.map((label, i) => {
      // A cell holding a span, as the label does, so the text lays out the same.
      const copy = document.createElement("span");
      copy.append(document.createElement("span"));
      copy.firstChild.textContent = label.querySelector(":scope > span")?.textContent ?? "";
      copy.style.gridColumn = String(i + 1);
      return copy;
    });
    paper.append(...copies);
    track.append(paper);

    const chosen = () => labels.findIndex((l) => l.querySelector(':scope > input[type="radio"]')?.checked) + 1;
    const on = (k) => copies.forEach((c, i) => c.toggleAttribute("data-on", i + 1 === k));
    let shown = chosen();
    if (shown > 0) track.style.setProperty("--seg-at", String(shown));
    on(shown);

    // The plate's box as an inset of the copy layer.
    const clip = () => {
      const p = paper.getBoundingClientRect();
      const t = thumb.getBoundingClientRect();
      return `inset(${t.top - p.top}px ${p.right - t.right}px ${p.bottom - t.bottom}px ${t.left - p.left}px)`;
    };
    let turn = 0;
    let wipe = null;
    const rest = () => {
      wipe?.cancel();
      wipe = null;
      paper.removeAttribute("data-moving");
      paper.style.clipPath = "";
    };

    track.addEventListener("change", () => {
      const next = chosen();
      if (next === 0 || next === shown) return;
      shown = next;
      const mine = ++turn;
      const motion = window.lazuliMotion;
      if (!motion || still()) {
        rest();
        const place = () => {
          track.style.setProperty("--seg-at", String(next));
          on(next);
        };
        if (motion) motion.flip(track, place);
        else place();
        return;
      }
      rest();
      const from = clip();
      let to = from;
      const name = () => thumb.style.viewTransitionName;
      motion.flip(track, () => {
        track.style.setProperty("--seg-at", String(next));
        on(next);
        paper.setAttribute("data-moving", "");
        paper.style.clipPath = from;
        to = clip();
      });
      // The plate's animation: a view-transition group where the browser has them, else the FLIP on the plate.
      const vt = name();
      let tries = 0;
      const find = () => {
        if (mine !== turn) return;
        const plate = vt
          ? document.getAnimations().find((a) => a.effect?.pseudoElement === `::view-transition-group(${vt})`)
          : thumb.getAnimations().find((a) => a.id === "lz-flip");
        if (!plate) {
          if (++tries < 12) requestAnimationFrame(find);
          else rest();
          return;
        }
        // Its timing and its keyframe curve (a view-transition group keeps the browser's own curve on its frames).
        const { duration, easing } = plate.effect.getTiming();
        const step = plate.effect.getKeyframes()[0]?.easing ?? "linear";
        wipe = paper.animate([{ clipPath: from, easing: step }, { clipPath: to }], { duration, easing, fill: "both" });
        if (plate.startTime !== null) wipe.startTime = plate.startTime;
        const own = wipe;
        own.finished.then(() => wipe === own && rest(), () => {});
      };
      requestAnimationFrame(find);
    });
  }
}

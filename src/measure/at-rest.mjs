// "At rest": every measurer that reads looks reads them with nothing moving, so a look is the same on
// every run whatever frame an animation is on. A style element turns transitions off; running animations
// (CSS and Web Animations API alike) are walked: a finite one (an entrance fade) is finished, so it stays
// at its final, visible frame; an endless one (a pulse) is cancelled, so the element shows its resting
// style. The endless ones cancelled at rest are kept in a page-side list and played again when the read
// is over. Motion driven by requestAnimationFrame (GSAP and similar) is not an animation the page lists
// and cannot be stopped. All are page expressions, for page.evaluate or DevTools Runtime.evaluate.
export const REST_ID = "lazuli-at-rest";
export const REST_CSS = "*, *::before, *::after { transition: none !important; }";
const LIST = "__lazuliAtRest";

// keep: add the endless animations cancelled now to the list played again by restOff.
const walk = (keep) => `
  for (const a of document.getAnimations()) {
    try {
      if (a.playState !== "running") continue;
      if (Number.isFinite(a.effect?.getComputedTiming?.().endTime)) a.finish();
      else {
        a.cancel();
        ${keep ? `window[${JSON.stringify(LIST)}].push(a);` : ""}
      }
    } catch { /* an animation that cannot be moved is left as it is */ }
  }`;

export const restOn = () =>
  `(() => {
    const s = document.createElement("style");
    s.id = ${JSON.stringify(REST_ID)};
    s.textContent = ${JSON.stringify(REST_CSS)};
    (document.head || document.documentElement).appendChild(s);
    window[${JSON.stringify(LIST)}] = [];
    ${walk(true)}
  })()`;

// After a state is forced (hover or active can start animations): the same walk, but what it cancels
// belongs to the forced state and goes when the state is cleared, so it is not played again.
export const restStill = () => `(() => { ${walk(false)} })()`;

// Styles are recomputed before the style goes (a forced state cleared just before does not transition
// back); then the endless animations cancelled at rest play again. No wait: finished ones stay finished.
export const restOff = () =>
  `(() => {
    document.documentElement.getBoundingClientRect();
    document.getElementById(${JSON.stringify(REST_ID)})?.remove();
    for (const a of window[${JSON.stringify(LIST)}] ?? []) {
      try { a.play(); } catch { /* left cancelled */ }
    }
    delete window[${JSON.stringify(LIST)}];
  })()`;

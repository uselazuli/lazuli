// The split reveal asks the runtime for its entrance: by line (data-form="lines") or by word (data-form="words"). The
// runtime moves only a heading that is below the view when it starts, and hides it only after it watches for it, so
// the first frame and a page with no script show the heading whole. What waits is the heading's text
// (data-part="text"), never the heading itself: its box stays shown in the page, as the steps of a scroll reveal wait
// inside their shown list. Under reduced motion or the still look nothing moves at all: the heading is simply there.
// The words are wrapped only while they move and are put back as plain text after, so assistive technology reads one
// heading.
{
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  for (const root of document.querySelectorAll('[data-element="split-reveal"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    if (still()) continue;
    window.lazuliMotion?.reveal?.(root.querySelector(':scope > [data-part="text"]') ?? root, { by: root.getAttribute("data-form") === "words" ? "word" : "line" });
  }
}

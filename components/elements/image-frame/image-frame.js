// The image frame. The reveal form only: a frame that is below the view when the script runs is watched, and only
// once the observer exists does it take data-state="waiting" (covered, or under reduced motion faded out); when a
// fifth of it comes into view it takes data-state="shown" and the CSS uncovers it with the motion tokens. A frame
// that touches the view at that moment, a browser with no IntersectionObserver and the still axis are left whole
// (no state). Before printing every waiting frame is shown.
{
  const still = () => document.documentElement.getAttribute("data-lz-motion") === "still";
  const waiting = new Set();
  const show = (el) => {
    waiting.delete(el);
    el.setAttribute("data-state", "shown");
  };
  for (const el of document.querySelectorAll('[data-element="image-frame"][data-form="reveal"]')) {
    if (el.hasAttribute("data-lz-ready")) continue;
    el.setAttribute("data-lz-ready", "");
    if (still() || !("IntersectionObserver" in window) || el.getBoundingClientRect().top < innerHeight) continue;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        show(el);
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    el.setAttribute("data-state", "waiting");
    waiting.add(el);
  }
  addEventListener("beforeprint", () => waiting.forEach(show));
}

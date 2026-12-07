// The beam-lines. Its moving form plays when the surface comes into view, never on load below the fold. A surface that
// touches the view when the script runs takes data-state="shown" at once (the CSS plays the move); one below the
// view takes data-state="waiting" (held at the first pose, drawn) once its observer exists, and "shown" when it rises
// past the bottom fifth of the view, read on the view rather than on the surface, so a surface many views tall starts
// too. The state is set whatever the form, so a surface switched to the moving form later moves
// then. With no script or no IntersectionObserver there is no state and the run never starts: the surface rests.
{
  for (const el of document.querySelectorAll('[data-element="beam-lines"]')) {
    if (el.hasAttribute("data-lz-ready")) continue;
    el.setAttribute("data-lz-ready", "");
    if (!("IntersectionObserver" in window)) continue;
    if (el.getBoundingClientRect().top < innerHeight) {
      el.setAttribute("data-state", "shown");
      continue;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        el.setAttribute("data-state", "shown");
      },
      { rootMargin: "0px 0px -20% 0px" },
    );
    io.observe(el);
    el.setAttribute("data-state", "waiting");
  }
}

// The table of contents follows the reading. An IntersectionObserver watches the headings its links point to, and
// a scroll listener (once a frame) reads again, so the end of the page is seen however short the last section is.
// The section whose heading last crossed the reading line (the upper third of the view) is the one being read;
// before any has, the first, once its heading is in view (a long introduction claims nothing); at the end of the
// page, the last whose heading is in view (a short last section never reaches the line). Its link takes
// aria-current="location" and the mark (the thick rule on the rail) moves to it. The mark slides by a CSS transition
// on the look's duration; under reduced motion and on the still look it jumps. A link that is followed becomes
// current at once. With no heading on the page to follow, nothing is claimed and no mark is drawn.
{
  const target = (a) => {
    try {
      return document.getElementById(decodeURIComponent(a.hash.slice(1)));
    } catch {
      return null;
    }
  };
  for (const root of document.querySelectorAll('[data-element="toc"]')) {
    if (root.hasAttribute("data-lz-ready") || typeof IntersectionObserver !== "function") continue;
    const pairs = [...root.querySelectorAll('a[href^="#"]')].map((a) => [a, target(a)]).filter(([, t]) => t);
    if (pairs.length === 0) continue;
    root.setAttribute("data-lz-ready", "");
    const mark = document.createElement("span");
    mark.setAttribute("data-part", "mark");
    mark.setAttribute("aria-hidden", "true");
    root.append(mark);

    let current = null;
    const place = () => {
      if (!current) return;
      const box = root.getBoundingClientRect();
      const at = current.getBoundingClientRect();
      const first = !mark.hasAttribute("data-on");
      // The first time it shows where it is, with no slide from the top.
      if (first) mark.style.transition = "none";
      mark.style.setProperty("--toc-mark-y", `${at.top - box.top}px`);
      mark.style.setProperty("--toc-mark-h", `${at.height}px`);
      if (first) {
        mark.getBoundingClientRect();
        mark.style.transition = "";
        mark.setAttribute("data-on", "");
      }
    };
    const choose = (link) => {
      if (link === current) return;
      current?.removeAttribute("aria-current");
      current = link;
      if (link) {
        link.setAttribute("aria-current", "location");
        place();
      } else mark.removeAttribute("data-on");
    };
    const read = () => {
      const line = innerHeight / 3;
      const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      let pick = null;
      for (const [link, t] of pairs) {
        const top = t.getBoundingClientRect().top;
        if (top <= line || (end && top < innerHeight)) pick = link;
      }
      if (!pick && pairs[0][1].getBoundingClientRect().top < innerHeight) pick = pairs[0][0];
      choose(pick);
    };

    // One observer reports headings crossing the reading line, one reports them entering or leaving the view; the
    // scroll listener catches the end of the page and the way back from it. All only ask for a new reading.
    const crossing = new IntersectionObserver(read, { rootMargin: "0px 0px -66% 0px" });
    const seen = new IntersectionObserver(read, { threshold: [0, 1] });
    for (const [, t] of pairs) {
      crossing.observe(t);
      seen.observe(t);
    }
    // A toc taken off the page lets go of the scroll listener and the observers at the next scroll.
    let asked = false;
    const onScroll = () => {
      if (!root.isConnected) {
        removeEventListener("scroll", onScroll);
        crossing.disconnect();
        seen.disconnect();
        return;
      }
      if (asked) return;
      asked = true;
      requestAnimationFrame(() => {
        asked = false;
        read();
      });
    };
    addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("click", (e) => {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (link && pairs.some(([a]) => a === link)) choose(link);
    });
    if (typeof ResizeObserver === "function") new ResizeObserver(place).observe(root);
  }
}

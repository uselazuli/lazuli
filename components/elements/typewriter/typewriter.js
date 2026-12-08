// The typewriter types its sentence in once, the first time it comes into view from below (data-state="typing"). A
// sentence in the first view when the page opens never types: it stands whole, as it does with no script, under
// reduced motion and on the still look. While it types, the real sentence stays in place painted clear (assistive
// technology reads it whole, once) and a copy hidden from assistive technology shows the typed letters, a caret, and
// the letters still to come in place but unseen, so the lines never break differently. Letters are graphemes, so an
// accented letter types as one. The pace is the look's --lz-stagger per letter, the whole line within CAP; the caret
// stays --lz-dur-3 after the last letter, then the copy is removed.
{
  const REDUCE = "(prefers-reduced-motion: reduce)";
  // The longest a sentence takes to type, whatever its length (our claim; well under the 5 s of WCAG 2.2.2).
  const CAP = 2400;
  const still = () => window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia(REDUCE).matches);
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? Math.max(0, parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1)) : 0;
  };
  const letters = (s) => ("Segmenter" in Intl ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map((g) => g.segment) : Array.from(s));
  const part = (name, text = "") => {
    const span = document.createElement("span");
    span.setAttribute("data-part", name);
    span.textContent = text;
    return span;
  };

  function type(root) {
    const text = root.querySelector(':scope > [data-part="text"]');
    const all = letters(text?.textContent ?? "");
    const per = Math.min(ms(root, "--lz-stagger"), CAP / Math.max(1, all.length));
    if (still() || !text || all.length < 2 || !per) return;
    const done = part("done");
    const rest = part("rest", all.join(""));
    const copy = part("typed");
    copy.setAttribute("aria-hidden", "true");
    copy.append(done, part("caret"), rest);
    root.append(copy);
    root.setAttribute("data-state", "typing");
    let start = 0;
    let frame = 0;
    let hold = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      clearTimeout(hold);
      copy.remove();
      root.removeAttribute("data-state");
    };
    const step = (now) => {
      start ||= now;
      const k = Math.min(all.length, 1 + Math.floor((now - start) / per));
      done.textContent = all.slice(0, k).join("");
      rest.textContent = all.slice(k).join("");
      if (k < all.length) frame = requestAnimationFrame(step);
      else hold = setTimeout(finish, ms(root, "--lz-dur-3"));
    };
    frame = requestAnimationFrame(step);
    matchMedia(REDUCE).addEventListener("change", (e) => e.matches && finish(), { once: true });
  }

  for (const root of document.querySelectorAll('[data-element="typewriter"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    if (still() || !("IntersectionObserver" in window) || root.getBoundingClientRect().top < innerHeight) continue;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      type(root);
    });
    io.observe(root);
  }
}

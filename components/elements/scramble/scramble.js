// The scramble plays once, the first time the line comes into view from below; a line already in view when the page
// opens stays still, so the first frame always reads it whole. Each letter settles at its own time: letter i at the
// runtime's stagger for i plus --lz-dur-3, so the whole line settles within a second; before that it shows another
// letter of the same line of about its width (so it never covers its neighbours), changed every TICK ms. The real
// letters stay in place, unseen while a stand-in shows over them (data-glyph), so nothing reflows. While it plays the
// root has data-state="resolving" and assistive technology reads a hidden-but-read copy of the line, never the
// stand-ins. At the end, or when the page is printed, the markup the line had comes back as it was. Under reduced
// motion or the still look it never plays, also when either is turned on after the page opened and before the line
// comes into view.
{
  // How often a settling letter changes its stand-in, in ms: a design choice (our claim), slower than every frame so
  // a letter reads as a letter.
  const TICK = 60;
  // How much wider or narrower than its letter a stand-in may be: a design choice (our claim); a letter with no
  // stand-in that close shows itself.
  const FIT = 0.15;
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  const ms = (el, name) => {
    const m = /^([\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1) : 0;
  };
  const make = (tag, part) => {
    const e = document.createElement(tag);
    if (part) e.setAttribute("data-part", part);
    return e;
  };
  for (const root of document.querySelectorAll('[data-element="scramble"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    root.setAttribute("data-lz-ready", "");
    const motion = window.lazuliMotion;
    if (still() || !motion?.stagger || !("IntersectionObserver" in window) || root.getBoundingClientRect().top < innerHeight) continue;
    let frame = 0;
    let saved = null;
    const finish = () => {
      cancelAnimationFrame(frame);
      if (!saved) return;
      root.replaceChildren(...saved);
      saved = null;
      root.removeAttribute("data-state");
    };
    const play = () => {
      if (still()) return;
      const text = root.textContent;
      const pool = [...text.replace(/\s/g, "")];
      if (pool.length < 2) return;
      saved = [...root.childNodes];
      const shown = make("span", "shown");
      shown.setAttribute("aria-hidden", "true");
      const letters = [];
      for (const ch of text) {
        if (/\s/.test(ch)) {
          shown.append(ch);
          continue;
        }
        const s = make("span");
        s.textContent = ch;
        shown.append(s);
        letters.push(s);
      }
      const spoken = make("span", "spoken");
      spoken.textContent = text;
      root.replaceChildren(spoken, shown);
      root.setAttribute("data-state", "resolving");
      // Each letter's stand-ins: the letters of the line about as wide as it, measured in place.
      const width = new Map();
      for (const s of letters) if (!width.has(s.textContent)) width.set(s.textContent, s.getBoundingClientRect().width);
      const near = letters.map((s) => {
        const w = width.get(s.textContent);
        const fit = pool.filter((c) => Math.abs(width.get(c) - w) <= w * FIT);
        return fit.length > 0 ? fit : [s.textContent];
      });
      const settle = ms(root, "--lz-dur-3");
      const at = letters.map((_, i) => motion.stagger(i, letters.length, root) + settle);
      const start = performance.now();
      let tick = -1;
      const step = (now) => {
        const t = now - start;
        const n = Math.floor(t / TICK);
        let left = 0;
        letters.forEach((s, i) => {
          if (t >= at[i]) {
            s.removeAttribute("data-glyph");
            return;
          }
          left++;
          if (n !== tick) s.setAttribute("data-glyph", near[i][Math.floor(Math.random() * near[i].length)]);
        });
        tick = n;
        if (left === 0) finish();
        else frame = requestAnimationFrame(step);
      };
      step(start);
    };
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      play();
    });
    io.observe(root);
    addEventListener("beforeprint", finish);
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => {
      if (!e.matches) return;
      io.disconnect();
      finish();
    });
  }
}

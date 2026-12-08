// The word swap plays once when it first comes into view (at once if it is in view when the page opens, after the first
// frame has shown the whole sentence): from the resting words it moves through the earlier words (data-part="earlier",
// hidden in the markup) and back to the resting ones, each held HOLD ms, the whole run within LIMIT ms, so it stops by
// itself before the five seconds after which WCAG 2.2.2 asks for a pause control. While it plays the root has
// data-state="swapping"; assistive technology reads the resting words from a hidden-but-read copy and never the words
// on the way, so it hears one sentence once. When it ends, when it is scrolled out of view or when the page is printed,
// the plain resting words come back. Under reduced motion or the still look it never plays, also when either is turned
// on after the page opened and before the sentence comes into view: the sentence rests as written. When there are more
// earlier words than swaps of --lz-dur-2 and a hold of HOLD_MIN fit in LIMIT, only the first that fit are shown. The play is spent when it
// starts: a fast scroll past the sentence starts it, rests it at once and never plays it again.
{
  // How long each word is held, in ms: a design choice (our claim), long enough to read a short phrase.
  const HOLD = 1400;
  // The longest the whole swap runs, in ms: a design choice (our claim), under the five seconds of WCAG 2.2.2.
  const LIMIT = 4500;
  // The shortest a word is held, in ms: a design choice (our claim), about the time to read one short word.
  const HOLD_MIN = 500;
  const still = () =>
    window.lazuliMotion?.prefersStill?.() ?? (document.documentElement.getAttribute("data-lz-motion") === "still" || matchMedia("(prefers-reduced-motion: reduce)").matches);
  const ms = (el, name) => {
    const m = /^([\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1) : 0;
  };
  const make = (tag, part, text) => {
    const e = document.createElement(tag);
    e.setAttribute("data-part", part);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  for (const root of document.querySelectorAll('[data-element="word-swap"]')) {
    const word = root.querySelector(':scope > [data-part="word"]');
    const earlier = [...root.querySelectorAll(':scope > [data-part="earlier"] > *')].map((e) => e.textContent.trim()).filter(Boolean);
    if (root.hasAttribute("data-lz-ready") || !word || earlier.length === 0) continue;
    root.setAttribute("data-lz-ready", "");
    if (still() || !("IntersectionObserver" in window)) continue;
    const resting = [...word.childNodes];
    const timers = [];
    let options = [];
    let shown = 0;
    let played = false;
    const finish = () => {
      // Keep watching until the play has started: a print dialog before the first view must not spend it.
      if (played) io.disconnect();
      for (const t of timers) clearTimeout(t);
      timers.length = 0;
      if (root.getAttribute("data-state") !== "swapping") return;
      word.replaceChildren(...resting);
      root.removeAttribute("data-state");
    };
    const show = (i) => {
      options[shown].setAttribute("data-state", "out");
      options[i].setAttribute("data-state", "in");
      shown = i;
    };
    const play = () => {
      if (still()) return;
      const dur = ms(root, "--lz-dur-2");
      const fit = Math.floor(LIMIT / (dur + HOLD_MIN));
      if (fit < 2) return;
      const words = [...earlier.slice(0, fit - 1), word.textContent.trim()];
      shown = words.length - 1;
      const stack = make("span", "stack");
      stack.setAttribute("aria-hidden", "true");
      options = words.map((w, i) => {
        const o = make("span", "option", w);
        if (i === shown) o.setAttribute("data-state", "in");
        return o;
      });
      stack.append(...options);
      word.replaceChildren(make("span", "spoken", words[words.length - 1]), stack);
      root.setAttribute("data-state", "swapping");
      // The resting words show first, then each earlier word, then the resting words again: as many holds as swaps.
      const swaps = words.length;
      const hold = Math.max(0, Math.min(HOLD, (LIMIT - swaps * dur) / swaps));
      const step = hold + dur;
      // Each swap is timed from the one before as it actually ran: a late timer (a busy page) delays the next swap by
      // its lateness and never shortens the word now showing.
      let i = 0;
      const next = () => {
        show(i++);
        timers.push(i < swaps ? setTimeout(next, step) : setTimeout(finish, dur));
      };
      timers.push(setTimeout(next, hold));
    };
    // Watched until the swap ends: a sentence scrolled out of view mid-swap rests at once, so it is never left moving
    // where no one sees it, nor found mid-swap when it comes back.
    const io = new IntersectionObserver((entries) => {
      const inView = entries[entries.length - 1].isIntersecting;
      if (played) {
        if (!inView) finish();
        return;
      }
      if (!inView) return;
      played = true;
      play();
      if (root.getAttribute("data-state") !== "swapping") io.disconnect();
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

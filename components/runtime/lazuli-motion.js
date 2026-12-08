// Lazuli motion runtime. Timing comes from the --lz-dur-*, --lz-ease-* and --lz-stagger tokens. Under reduced motion or
// data-lz-motion="still" nothing moves (at most a --lz-dur-1 fade). scripts/build-runtime.mjs writes the classic build.

// MR2 cutoff for an entrance, stagger included.
const ENTRANCE_CAP = 1000;
const REDUCE = "(prefers-reduced-motion: reduce)";
let uid = 0;
const hidden = new Set();
let printing;

function make(tag, css = "", cls = "") {
  const e = document.createElement(tag);
  e.style.cssText = css;
  if (cls) e.className = cls;
  return e;
}

const token = (el, name) => getComputedStyle(el || document.documentElement).getPropertyValue(name).trim();

// A duration token in ms, 0 when missing.
function dur(el, name) {
  const m = /^(-?[\d.]+)(m?s)$/.exec(token(el, name));
  return m ? Math.max(0, parseFloat(m[1]) * (m[2] == "s" ? 1000 : 1)) : 0;
}

// el.animate; ease-out when the curve is unreadable, null when it cannot animate.
function play(el, frames, opts) {
  for (const easing of [opts.easing || "ease-out", "ease-out"]) {
    try {
      return el.animate(frames, { ...opts, easing });
    } catch {}
  }
  return null;
}

const done = (anims) => Promise.allSettled(anims.map((a) => a?.finished));

const fade = (el, from = 0) => play(el, { opacity: [from, 1] }, { duration: dur(el, "--lz-dur-1"), easing: token(el, "--lz-ease-out") });

export function prefersStill() {
  return document.documentElement.dataset.lzMotion == "still" || matchMedia(REDUCE).matches;
}

// Start of item i of count in ms: --lz-stagger steps, shortened so the last one ends within ENTRANCE_CAP.
export function stagger(i, count, el) {
  if (count < 2 || prefersStill()) return 0;
  const room = Math.max(0, ENTRANCE_CAP - dur(el, "--lz-dur-3"));
  return Math.floor(i * Math.min(dur(el, "--lz-stagger"), room / (count - 1)));
}

// Each word (never a letter) in a span.
function words(el) {
  const out = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const node of nodes) {
    if (!node.data.trim()) continue;
    const frag = document.createDocumentFragment();
    for (const bit of node.data.split(/(\s+)/)) {
      if (!bit) continue;
      if (/^\s/.test(bit)) {
        frag.append(bit);
        continue;
      }
      const span = make("span", "display:inline-block", "lz-word");
      span.textContent = bit;
      frag.append(span);
      out.push(span);
    }
    node.replaceWith(frag);
  }
  return out;
}

function groups(el, ws, by) {
  if (!ws.length) return [[el]];
  if (by == "word") return ws.map((w) => [w]);
  const lines = [];
  let top = -Infinity;
  for (const w of ws) {
    const t = w.getBoundingClientRect().top;
    if (t > top + w.offsetHeight / 2) {
      lines.push([]);
      top = t;
    }
    lines.at(-1).push(w);
  }
  return lines;
}

function enter(el, by) {
  hidden.delete(el);
  const anims = [];
  let ws = [];
  try {
    const still = prefersStill();
    if (!still && (by == "line" || by == "word")) ws = words(el);
    const parts = still ? [[el]] : groups(el, ws, by);
    const duration = dur(el, still ? "--lz-dur-1" : "--lz-dur-3");
    const easing = token(el, "--lz-ease-out");
    const frames = still ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ["translateY(0.6em)", "none"] };
    parts.forEach((group, i) => {
      const delay = stagger(i, parts.length, el);
      for (const part of group) anims.push(play(part, frames, { duration, delay, easing, fill: "backwards" }));
    });
  } finally {
    // el ends visible whatever happens.
    el.style.opacity = "";
  }
  if (ws.length) done(anims).then(() => {
    for (const w of ws) w.replaceWith(w.textContent);
    el.normalize();
  });
}

// Entrance on view. Only an element below the view is hidden, after its observer exists.
export function reveal(el, { by = "block" } = {}) {
  if (!el || !("IntersectionObserver" in window) || !("animate" in el) || el.getBoundingClientRect().top < innerHeight) return;
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    enter(el, by);
  });
  io.observe(el);
  el.style.opacity = "0";
  hidden.add(el);
  if (!printing) addEventListener("beforeprint", () => hidden.forEach((h) => (h.style.opacity = "")));
  printing = true;
}

// el's style to props (plain object, camelCase) along --lz-ease-spring from where it is now; an interrupted spring
// goes on a frame the way it moved.
export function spring(el, props) {
  const now = getComputedStyle(el);
  const from = {};
  let on;
  for (const k in props) from[k] = now[k];
  for (const a of el.getAnimations()) if (a.id == "lz-spring") {
    a.currentTime += 16;
    on = { offset: .1 };
    for (const k in props) on[k] = now[k];
    a.cancel();
  }
  Object.assign(el.style, props);
  let a = null;
  if (!prefersStill()) a = play(el, on ? [from, on, props] : [from, props], { duration: dur(el, "--lz-dur-2"), easing: token(el, "--lz-ease-spring") });
  else if ("opacity" in props) a = play(el, { opacity: [from.opacity, props.opacity] }, { duration: dur(el, "--lz-dur-1"), easing: token(el, "--lz-ease-out") });
  if (a) a.id = "lz-spring";
  return a;
}

function delta(r, n) {
  return { x: r.left + r.width / 2 - (n.left + n.width / 2), y: r.top + r.height / 2 - (n.top + n.height / 2), sx: r.width / n.width, sy: r.height / n.height };
}
const idle = (d) => Math.abs(d.x) < .5 && Math.abs(d.y) < .5 && Math.abs(d.sx - 1) < .01 && Math.abs(d.sy - 1) < .01;

// FLIP of el and its children around mutate(), in a view transition where the API exists.
export async function flip(el, mutate) {
  if (prefersStill()) {
    await mutate();
    await done([fade(el, .5)]);
    return;
  }
  const boxes = [el, ...el.children];
  const duration = dur(el, "--lz-dur-2");
  const easing = token(el, "--lz-ease-in-out");
  if (typeof document.startViewTransition == "function") {
    const id = ++uid;
    const names = new Map(boxes.map((b, i) => [b, (b.style.viewTransitionName = `lz-flip-${id}-${i}`)]));
    try {
      const t = document.startViewTransition(mutate);
      t.ready
        .then(() => {
          for (const a of document.getAnimations()) {
            if (a.effect?.pseudoElement?.startsWith("::view-transition")) a.effect.updateTiming({ duration, easing });
          }
        })
        .catch(() => {});
      await t.updateCallbackDone;
      await t.finished;
    } finally {
      // A later flip may have renamed them.
      for (const [b, n] of names) if (b.style.viewTransitionName == n) b.style.viewTransitionName = "";
    }
    return;
  }
  // Seen now, a running flip included.
  const first = new Map(boxes.map((b) => [b, b.getBoundingClientRect()]));
  for (const b of boxes) for (const a of b.getAnimations()) if (a.id == "lz-flip") a.cancel();
  await mutate();
  const last = el.getBoundingClientRect();
  const own = delta(first.get(el), last);
  const moves = [];
  for (const [b, r] of first) {
    if (!b.isConnected) continue;
    const n = b.getBoundingClientRect();
    if (!n.width || !n.height) continue;
    let d = delta(r, n);
    if (b != el) {
      // In a resized el only el moves; a moved el carries its children.
      if (!idle({ ...own, x: 0, y: 0 })) continue;
      d = { ...d, x: d.x - own.x, y: d.y - own.y };
    }
    if (idle(d)) continue;
    const a = play(b, { translate: [`${d.x}px ${d.y}px`, "0 0"], scale: [`${d.sx} ${d.sy}`, "1 1"] }, { duration, easing });
    if (a) a.id = "lz-flip";
    moves.push(a);
  }
  await done(moves);
}

// Counts to `to` with a rolling column per digit; plain text at rest.
export async function ticker(el, to) {
  const text = String(to);
  // Column starts in %, rightmost first; an interrupted count starts where it is seen.
  const strips = [...el.querySelectorAll(".lz-strip")];
  const prev = strips.length
    ? strips.map((s) => (new DOMMatrixReadOnly(getComputedStyle(s).transform).m42 / s.offsetHeight) * 100).reverse()
    : (el.dataset.lzTicker ?? el.textContent).replace(/\D/g, "").split("").reverse().map((d) => -d * 10);
  el.dataset.lzTicker = text;
  if (prefersStill()) {
    el.textContent = text;
    return;
  }
  const spoken = make("span", "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap");
  spoken.textContent = text;
  const shown = make("span", "white-space:nowrap;font-variant-numeric:tabular-nums");
  shown.setAttribute("aria-hidden", "true");
  const duration = dur(el, "--lz-dur-3");
  const easing = token(el, "--lz-ease-out");
  const runs = [];
  let place = text.replace(/\D/g, "").length;
  for (const ch of text) {
    if (!/\d/.test(ch)) {
      shown.append(ch);
      continue;
    }
    place--;
    const col = make("span", "display:inline-block;height:1lh;overflow:hidden;vertical-align:top");
    const strip = make("span", "display:block;white-space:pre", "lz-strip");
    strip.textContent = "0123456789".split("").join("\n");
    col.append(strip);
    shown.append(col);
    runs.push(play(strip, { transform: [`translateY(${prev[place] ?? 0}%)`, `translateY(${-ch * 10}%)`] }, { duration, easing, fill: "forwards" }));
  }
  el.replaceChildren(spoken, shown);
  await done(runs);
  if (shown.isConnected) el.textContent = text;
}

// Pointer position over el into --lz-px and --lz-py (0 to 1); off on coarse pointers. Returns a stop function.
export function pointer(el) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return () => {};
  let frame = 0;
  let x = 0;
  let y = 0;
  const clamp = (v) => Math.min(1, Math.max(0, v)).toFixed(3);
  const write = () => {
    frame = 0;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    el.style.setProperty("--lz-px", clamp((x - r.left) / r.width));
    el.style.setProperty("--lz-py", clamp((y - r.top) / r.height));
  };
  const move = (e) => {
    if (e.pointerType == "touch" || prefersStill()) return;
    x = e.clientX;
    y = e.clientY;
    frame ||= requestAnimationFrame(write);
  };
  const leave = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    el.style.removeProperty("--lz-px");
    el.style.removeProperty("--lz-py");
  };
  const query = matchMedia(REDUCE);
  const change = () => query.matches && leave();
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerleave", leave);
  query.addEventListener("change", change);
  return () => {
    leave();
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerleave", leave);
    query.removeEventListener("change", change);
  };
}

// A loop with a pause control (WCAG 2.2.2) at 3 em per --lz-dur-3 (a design choice). Reduced motion: paused, content
// wrapping, loop built on the first play. Labels: data-lz-pause, data-lz-play.
export function marquee(el) {
  const labels = { pause: el.dataset.lzPause || "Pause", play: el.dataset.lzPlay || "Play" };
  const button = make("button", "", "lz-marquee-toggle");
  button.type = "button";
  const view = make("div", "flex:1;min-width:0", "lz-marquee-view");
  view.id = `lz-marquee-${++uid}`;
  button.setAttribute("aria-controls", view.id);
  const track = make("div", "", "lz-marquee-track");
  const gap = "var(--lz-marquee-gap,var(--lz-space))";
  const group = make("div", `display:flex;flex-wrap:wrap;gap:${gap};padding-inline-end:${gap}`);
  group.append(...el.childNodes);
  track.append(group);
  view.append(track);
  el.append(button, view);

  let loop;
  let chosen = prefersStill();
  const held = {};
  // Copies cover the view plus one group; the loop travels one group.
  const fit = () => {
    const w = group.offsetWidth;
    if (!w) return;
    while (track.children.length < 1 + Math.ceil(view.clientWidth / w)) {
      const copy = group.cloneNode(true);
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      for (const e of copy.querySelectorAll("[id]")) e.removeAttribute("id");
      track.append(copy);
    }
    const ms = (w / parseFloat(getComputedStyle(el).fontSize) / 3) * dur(el, "--lz-dur-3");
    if (!loop || !ms) return ms;
    const p = (loop.currentTime % loop.effect.getTiming().duration) / loop.effect.getTiming().duration || 0;
    loop.effect.setKeyframes({ transform: ["translateX(0)", `translateX(${-w}px)`] });
    loop.effect.updateTiming({ duration: ms });
    loop.currentTime = p * ms;
    return ms;
  };
  const sync = () => {
    button.textContent = chosen ? labels.play : labels.pause;
    const stop = chosen || held.pointer || held.focus;
    if (!stop && !loop) {
      view.style.overflow = "hidden";
      track.style.cssText = "display:flex;width:max-content";
      group.style.flexWrap = "nowrap";
      group.style.flex = "none";
      const ms = fit();
      if (ms) loop = play(track, { transform: ["translateX(0)", `translateX(${-group.offsetWidth}px)`] }, { duration: ms, iterations: Infinity, easing: "linear" });
    }
    if (loop) stop ? loop.pause() : loop.play();
  };
  button.addEventListener("click", () => {
    chosen = !chosen;
    sync();
  });
  const hold = (kind, on) => () => {
    held[kind] = on;
    sync();
  };
  view.addEventListener("pointerenter", hold("pointer", true));
  view.addEventListener("pointerleave", hold("pointer", false));
  view.addEventListener("focusin", hold("focus", true));
  view.addEventListener("focusout", hold("focus", false));
  matchMedia(REDUCE).addEventListener("change", (e) => {
    if (!e.matches) return;
    chosen = true;
    sync();
  });
  if ("ResizeObserver" in window) new ResizeObserver(() => (loop ? fit() : sync())).observe(view);
  sync();
  return button;
}

// For element scripts; the classic build sets it itself.
if (!window.lazuliMotion) window.lazuliMotion = Object.freeze({ prefersStill, stagger, reveal, spring, flip, ticker, pointer, marquee });

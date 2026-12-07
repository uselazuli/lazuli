// An init script, evaluated in every frame before any page script as a function expression:
// (cfg) => void, installed as `(${source})(${JSON.stringify(cfg)})`. Plain script, no imports. Only the
// main frame's recording is read; frames of the page (iframes) record their own and are never read.
// cfg = { maxAnimations, moveProps }: MAX_ANIMATIONS and MOVE_PROPS of src/measure/timeline.mjs.
// It never acts on the page: it reads document.getAnimations() once per animation frame (and on
// animationstart and transitionrun, capture phase, so an animation shorter than a busy frame is still
// seen), and observes long frames and layout shifts. Records are plain data; targets holds the
// elements and holders the ancestors each had when first recorded, read back only through the composition
// reader "motion".
(cfg) => {
  if (window.__lazuliMotion) return;
  const moveProps = cfg.moveProps;
  const recorded = new WeakSet();
  const indexOf = new Map();
  const kebab = (key) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const NOT_PROPS = new Set(["offset", "computedOffset", "easing", "composite"]);
  const state = {
    step: "load",
    stepEl: null,
    targets: [],
    holders: [],
    animations: [],
    cut: 0,
    longFrames: [],
    longFrameApi: null,
    shifts: [],
    timeOrigin: performance.timeOrigin,
  };
  // A text node counts as its parent element; a pseudo-element records its host.
  const targetOf = (node) => {
    const el = node && node.nodeType === 3 ? node.parentElement : node;
    if (!el || el.nodeType !== 1) return null;
    if (!indexOf.has(el)) {
      indexOf.set(el, state.targets.length);
      state.targets.push(el);
      // The element's ancestors as they are now, nearest first: a script may take the element out after its
      // animation (split words unwrapped once they have risen), and the reader then reads the nearest one left.
      const holders = [];
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) holders.push(p);
      state.holders.push(holders);
    }
    return indexOf.get(el);
  };
  const valuesAt = (frame) => {
    const out = {};
    if (!frame) return out;
    for (const [key, value] of Object.entries(frame)) {
      const prop = kebab(key);
      if (prop === "opacity" || moveProps.includes(prop)) out[prop] = String(value);
    }
    return out;
  };
  const record = (a) => {
    if (!a || recorded.has(a)) return;
    recorded.add(a);
    if (state.animations.length >= cfg.maxAnimations) {
      state.cut += 1;
      return;
    }
    const effect = a.effect;
    const kind = typeof CSSAnimation === "function" && a instanceof CSSAnimation
      ? "css-animation"
      : typeof CSSTransition === "function" && a instanceof CSSTransition ? "css-transition" : "web-animation";
    const timing = effect && effect.getTiming ? effect.getTiming() : {};
    const computed = effect && effect.getComputedTiming ? effect.getComputedTiming() : {};
    let frames = [];
    try {
      frames = effect && effect.getKeyframes ? effect.getKeyframes() : [];
    } catch {
      frames = [];
    }
    const props = [];
    for (const f of frames) {
      for (const key of Object.keys(f)) {
        if (NOT_PROPS.has(key)) continue;
        const prop = kebab(key);
        if (!props.includes(prop)) props.push(prop);
      }
    }
    const keyframeEasings = frames.map((f) => f.easing);
    // The easing of the last keyframe applies to no interval, so it is left out of the sameness test.
    const used = keyframeEasings.length > 1 ? keyframeEasings.slice(0, -1) : keyframeEasings;
    let easing = timing.easing ?? "linear";
    if (easing === "linear" && used.length > 0 && used.every((e) => e === used[0])) easing = used[0];
    const iterations = timing.iterations === Infinity ? "infinite" : timing.iterations ?? 1;
    const pseudo = effect && effect.pseudoElement ? effect.pseudoElement : null;
    // Whether the animated element is the element the current step acted on, holds it or sits inside it
    // null when the step acted on no element (load, scroll).
    const el = effect && effect.target ? effect.target : null;
    const on = state.stepEl;
    const related = on ? !!el && (el === on || on.contains(el) || el.contains(on)) : null;
    state.animations.push({
      step: state.step,
      startMs: Math.round(typeof a.startTime === "number" ? a.startTime : performance.now()),
      kind,
      name: kind === "css-animation" ? a.animationName : kind === "css-transition" ? a.transitionProperty : a.id || "",
      target: effect ? targetOf(effect.target) : null,
      ...(pseudo ? { pseudo } : {}),
      delayMs: Number(timing.delay) || 0,
      durationMs: typeof computed.duration === "number" ? computed.duration : Number(timing.duration) || 0,
      iterations,
      easing,
      properties: kind === "css-transition" ? [a.transitionProperty] : props,
      keyframeEasings,
      from: valuesAt(frames[0]),
      to: valuesAt(frames[frames.length - 1]),
      related,
      // A scroll or view timeline: the scroll position is the curve, not the timing function.
      scrollLinked: !!a.timeline && a.timeline !== document.timeline,
    });
  };
  const scan = () => {
    for (const a of document.getAnimations()) record(a);
  };
  const tick = () => {
    scan();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const fromEvent = (e) => {
    const el = e.target;
    if (el && typeof el.getAnimations === "function") {
      for (const a of el.getAnimations({ subtree: true })) record(a);
    }
  };
  document.addEventListener("animationstart", fromEvent, true);
  document.addEventListener("transitionrun", fromEvent, true);

  const types = (typeof PerformanceObserver === "function" && PerformanceObserver.supportedEntryTypes) || [];
  const api = types.includes("long-animation-frame") ? "long-animation-frame" : types.includes("longtask") ? "longtask" : null;
  state.longFrameApi = api;
  if (api) {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) state.longFrames.push({ startMs: Math.round(e.startTime), durationMs: Math.round(e.duration) });
    }).observe({ type: api, buffered: true });
  }
  if (types.includes("layout-shift")) {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const sources = [];
        for (const s of e.sources || []) {
          const i = targetOf(s.node);
          if (i !== null && !sources.includes(i)) sources.push(i);
        }
        state.shifts.push({ startMs: Math.round(e.startTime), value: e.value, hadRecentInput: e.hadRecentInput, sources });
      }
    }).observe({ type: "layout-shift", buffered: true });
  }

  window.__lazuliMotion = {
    get step() {
      return state.step;
    },
    targets: state.targets,
    holders: state.holders,
    animations: state.animations,
    longFrames: state.longFrames,
    get longFrameApi() {
      return state.longFrameApi;
    },
    shifts: state.shifts,
    timeOrigin: state.timeOrigin,
    get cut() {
      return state.cut;
    },
    // Every later record carries this step (and, through related, whether it runs on el, the element the
    // step acts on); returns the page time of the mark.
    mark(label, el) {
      scan();
      state.step = String(label);
      state.stepEl = el && el.nodeType === 1 ? el : null;
      return performance.now();
    },
    running() {
      scan();
      return document.getAnimations().filter((a) => a.playState === "running").length;
    },
  };
}

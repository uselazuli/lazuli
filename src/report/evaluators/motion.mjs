import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";
import { TIMING_TOLERANCE_MS } from "../../measure/timeline.mjs";

// Evaluators of the motion measurer (src/measure/motion.mjs). Each one reads only what was recorded and
// gives null when nothing of its kind was read (no vacuous pass). Timed readings near a cutoff are not
// judged: the evaluator gives null and writes a note on the report (once, as evaluate may run twice).

const plural = (n, one, many) => (n === 1 ? one : many);
const MICRO = new Set(["hover", "focus", "click"]);
const PAGE = new Set(["load", "scroll"]);
const finite = (a) => a.endMs !== null;
// A scroll-linked animation (animation-timeline) runs with the scroll position, not with time: it has no length.
const timed = (a) => finite(a) && a.scrollLinked !== true;
const LINEAR = new Set(["linear", "cubic-bezier(0, 0, 1, 1)"]);
const listing = (props) => props.join(" and ");

function noteOn(m, text) {
  const r = m.motion;
  if (!Array.isArray(r.notes)) r.notes = [];
  if (!r.notes.includes(text)) r.notes.push(text);
}

const animationsOf = (m) => m.motion?.exact?.animations ?? null;
const durationLine = (a) => `${a.selector} on ${a.trigger}: ${a.name}, ${a.endMs} ms`;
const longestFirst = (list) => [...list].sort((a, b) => b.endMs - a.endMs);

function microDuration(rule, m) {
  const all = animationsOf(m);
  const maxMs = rule.threshold?.maxMs;
  if (!all || !Number.isFinite(maxMs)) return null;
  const list = all.filter((a) => MICRO.has(a.trigger) && timed(a));
  if (list.length === 0) return null;
  const long = list.filter((a) => a.endMs > maxMs);
  if (long.length > 0) {
    const n = long.length;
    return makeFinding(rule, m.width, "hint", `${n} ${plural(n, "microinteraction takes", "microinteractions take")} longer than ${maxMs} ms.`, listed(longestFirst(long).map(durationLine)));
  }
  const n = list.length;
  return makeFinding(rule, m.width, "pass", `${n} ${plural(n, "microinteraction finishes", "microinteractions finish")} within ${maxMs} ms.`);
}

function transitionDuration(rule, m) {
  const all = animationsOf(m);
  const maxMs = rule.threshold?.maxMs;
  if (!all || !Number.isFinite(maxMs)) return null;
  const list = all.filter((a) => PAGE.has(a.trigger) && timed(a));
  if (list.length === 0) return null;
  const long = list.filter((a) => a.endMs > maxMs);
  if (long.length > 0) {
    const n = long.length;
    return makeFinding(rule, m.width, "hint", `${n} ${plural(n, "transition or entrance takes", "transitions or entrances take")} longer than ${maxMs} ms, delay included.`, listed(longestFirst(long).map(durationLine)));
  }
  const n = list.length;
  return makeFinding(rule, m.width, "pass", `${n} ${plural(n, "transition or entrance finishes", "transitions and entrances finish")} within ${maxMs} ms, delay included.`);
}

function easing(rule, m) {
  const all = animationsOf(m);
  if (!all) return null;
  const linked = all.filter((a) => a.scrollLinked === true && a.moves);
  if (linked.length > 0) {
    const n = linked.length;
    noteOn(m, `${n} ${plural(n, "animation linked to scroll (animation-timeline) is not judged for easing: the scroll position is its curve.", "animations linked to scroll (animation-timeline) are not judged for easing: the scroll position is their curve.")}`);
  }
  const list = all.filter((a) => a.scrollLinked !== true && finite(a) && a.moves);
  if (list.length === 0) return null;
  const linear = list.filter((a) => LINEAR.has(a.easing));
  if (linear.length > 0) {
    const n = linear.length;
    return makeFinding(rule, m.width, "hint", `${n} moving ${plural(n, "animation runs", "animations run")} at a constant speed (linear).`, listed(linear.map((a) => `${a.selector} on ${a.trigger}: ${a.name}`)));
  }
  const n = list.length;
  return makeFinding(rule, m.width, "pass", `None of the ${n} moving ${plural(n, "animation", "animations")} runs at a constant speed.`);
}

function properties(rule, m) {
  const all = animationsOf(m);
  if (!all || all.length === 0) return null;
  const layout = all.filter((a) => a.layoutProps.length > 0);
  if (layout.length > 0) {
    const n = layout.length;
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, "animation changes", "animations change")} layout properties, which lays the page out again on every frame.`,
      listed(layout.map((a) => `${a.selector}: ${a.layoutProps.join(", ")}`)),
    );
  }
  const n = all.length;
  return makeFinding(rule, m.width, "pass", `${n} ${plural(n, "animation changes", "animations change")} no layout property.`);
}

// Two entrances are the same animation when they change the same properties between the same values over
// the same duration with the same curve; delay and name do not count (a stagger of
// one fade is one animation).
const sameKey = (a) => JSON.stringify([a.properties, a.from, a.to, a.durationMs, a.easing]);

function sameness(rule, m) {
  const all = animationsOf(m);
  const min = rule.threshold?.minEntrances;
  if (!all || !Number.isFinite(min)) return null;
  const list = all.filter((a) => a.entrance);
  if (list.length < min) return null;
  const kinds = new Set(list.map(sameKey));
  const n = list.length;
  if (kinds.size === 1) {
    const a = list[0];
    return makeFinding(rule, m.width, "hint", `All ${n} entrances are the same animation: ${listing(a.properties)} over ${a.durationMs} ms, ${a.easing}.`);
  }
  return makeFinding(rule, m.width, "pass", `The ${n} entrances use ${kinds.size} different animations.`);
}

function reduced(rule, m) {
  const r = m.motion?.exact?.reduced;
  if (!r || !(r.moving > 0)) return null;
  const n = r.moving;
  const k = r.kept.length;
  if (k > 0) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${k} of ${n} moving ${plural(n, "animation", "animations")} still ${plural(k, "moves", "move")} with reduced motion asked for.`,
      listed(r.kept.map((a) => `${a.selector}: ${a.name} (${a.properties.join(", ")})`)),
    );
  }
  return makeFinding(rule, m.width, "pass", `With reduced motion asked for, none of the ${n} moving ${plural(n, "animation", "animations")} still moves.`);
}

function longFrames(rule, m) {
  const t = m.motion?.timed;
  const max = rule.threshold?.maxFrameMs;
  if (!t || t.longFrameApi == null || !Array.isArray(t.longFrames) || !Number.isFinite(max)) return null;
  const long = t.longFrames.filter((f) => f.durationMs > max + TIMING_TOLERANCE_MS);
  if (long.length > 0) {
    const n = long.length;
    const sorted = [...long].sort((a, b) => b.durationMs - a.durationMs);
    return makeFinding(rule, m.width, "hint", `${n} ${plural(n, "frame", "frames")} took longer than ${max} ms while the page was recorded on this machine.`, listed(sorted.map((f) => `${f.step}: ${f.durationMs} ms`)));
  }
  const near = t.longFrames.filter((f) => f.durationMs > max - TIMING_TOLERANCE_MS);
  if (near.length === 0) return makeFinding(rule, m.width, "pass", `No frame took longer than ${max} ms while the page was recorded on this machine.`);
  const ms = Math.max(...near.map((f) => f.durationMs));
  noteOn(m, `A frame of ${ms} ms is within the measurement tolerance (${TIMING_TOLERANCE_MS} ms) of the ${max} ms cutoff; long frames were not judged.`);
  return null;
}

// The score is compared as printed, to three decimals (exact, no tolerance).
function layoutShift(rule, m) {
  const shift = m.motion?.timed?.shift;
  const max = rule.threshold?.maxShift;
  if (!shift || !Number.isFinite(max)) return null;
  const s = shift.score.toFixed(3);
  if (Number(s) > max) {
    return makeFinding(rule, m.width, "hint", `Content jumped: layout shift score ${s}, above ${max}.`, listed(shift.top.map((x) => `${x.selector} moved (${x.value.toFixed(3)})`)));
  }
  return makeFinding(rule, m.width, "pass", `Layout shift score ${s}, at or under ${max}.`);
}

// Seconds as read: 5000 -> "5", 7012 -> "7", 1250 -> "1.3" (one decimal at most).
const seconds = (ms) => String(Number((ms / 1000).toFixed(1)));
const filmOf = (m) => (m.motion?.written ?? []).find((f) => /filmstrip\.png$/.test(f)) ?? null;

// Settle: the last change after load outside moving content, judged with TIMING_TOLERANCE_MS.
function settle(rule, m) {
  const s = m.motion?.timed?.settle;
  const max = rule.threshold?.maxSettleMs;
  if (!s || !Number.isFinite(max)) return null;
  // Areas that keep moving were left out of the reading (moving content judges them): say so in the text.
  const n = s.ignoredAreas ?? 0;
  const outside = n > 0 ? `, outside ${n} ${plural(n, "area that keeps", "areas that keep")} moving` : "";
  if (s.unsettled) {
    const ended = m.motion.timed.frames?.windowMs ?? s.lastChangeMs;
    return makeFinding(rule, m.width, "hint", `The screen was still changing when the recording ended, ${ended} ms after load${outside}.`);
  }
  if (s.lastChangeMs > max + TIMING_TOLERANCE_MS) return makeFinding(rule, m.width, "hint", `The screen was still changing ${s.lastChangeMs} ms after load${outside}.`);
  if (s.lastChangeMs <= max - TIMING_TOLERANCE_MS) return makeFinding(rule, m.width, "pass", `The screen was still ${s.lastChangeMs} ms after load${outside}.`);
  noteOn(m, `The screen settled ${s.lastChangeMs} ms after load, within the measurement tolerance (${TIMING_TOLERANCE_MS} ms) of the ${max} ms cutoff; it was not judged.`);
  return null;
}

// Banding: exact readings of the lossless gradient clips.
function banding(rule, m) {
  const list = m.motion?.exact?.banding;
  const max = rule.threshold?.maxBandPx;
  if (!Array.isArray(list) || list.length === 0 || !Number.isFinite(max)) return null;
  const n = list.length;
  const wide = list.filter((g) => g.widestBandPx > max);
  if (wide.length > 0) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${wide.length} of ${n} ${plural(n, "gradient shows", "gradients show")} bands wider than ${max} px.`,
      listed(wide.map((g) => `${g.selector}: bands up to ${g.widestBandPx} px, ${g.steps} steps, ${g.levelStep} ${plural(g.levelStep, "level", "levels")} apart`)),
    );
  }
  return makeFinding(rule, m.width, "pass", `${n} ${plural(n, "gradient shows", "gradients show")} no band wider than ${max} px.`);
}

// Flashes (WCAG 2.2 2.3.1, a norm): fail only on flashes in place; an over-limit count that involves
// movement goes to the reviewer. A count at or under the limit is not judged when frames came too slowly.
function flashes(rule, m) {
  const t = m.motion?.timed;
  const max = rule.threshold?.maxFlashes;
  const fr = t?.frames;
  if (!t?.flashes || !fr || !(fr.count > 0) || !Number.isFinite(max)) return null;
  // Slow frames can only undercount, so a count over the limit stands whatever the frame interval
  // only a count at or under the limit is left unjudged when frames came too slowly.
  const f = t.flashes;
  if (f.inPlace.maxPerSecond > max) {
    return makeFinding(rule, m.width, "fail", `Content flashes ${f.inPlace.maxPerSecond} times in one second, more than ${max}.`, [`from ${f.inPlace.at} ms after load`]);
  }
  if (f.maxPerSecond > max) {
    const film = filmOf(m);
    return makeFinding(
      rule,
      m.width,
      "hint",
      `Content may flash ${f.maxPerSecond} times in one second, more than ${max}, but it moves at the same time; check the frames by eye.`,
      [`from ${f.at} ms after load`, ...(film ? [film] : [])],
    );
  }
  const limit = 1000 / (2 * (max + 1));
  if (fr.changeIntervalMs !== null && fr.changeIntervalMs > limit) {
    noteOn(m, `Frames came every ${Math.round(fr.changeIntervalMs)} ms while the screen changed, too slow to count ${max} flashes in a second; flashes were not checked.`);
    return null;
  }
  if (fr.changeIntervalMs === null) {
    return makeFinding(rule, m.width, "pass", `No flash in ${fr.count} frames over ${seconds(fr.windowMs)} s in the first view; the screen never changed in two frames in a row.`);
  }
  return makeFinding(
    rule,
    m.width,
    "pass",
    `No more than ${max} flashes in any second in the first view over ${fr.count} frames; frames came every ${Math.round(fr.changeIntervalMs)} ms while the screen changed, so a shorter flash is not seen.`,
  );
}

// Moving content (WCAG 2.2 2.2.2, a norm): content that moves for more than maxMovingMs needs a control
// named pause, stop or hide; whether it pauses that content is for the reviewer.
function moving(rule, m) {
  const t = m.motion?.timed;
  const max = rule.threshold?.maxMovingMs;
  const list = t?.moving;
  const w = t?.frames?.windowMs;
  if (!Array.isArray(list) || !Number.isFinite(max) || !Number.isFinite(w)) return null;
  if (w <= max) {
    noteOn(m, `The recording lasted ${seconds(w)} s, not more than ${seconds(max)} s; moving content was not checked.`);
    return null;
  }
  if (list.length === 0) return makeFinding(rule, m.width, "pass", `Nothing moved for more than ${seconds(max)} s in the first view over the ${seconds(w)} s recorded after load.`);
  const controls = m.motion?.exact?.pauseControls ?? [];
  if (controls.length > 0) {
    return makeFinding(rule, m.width, "pass", `Content moves for more than ${seconds(max)} s and a control named "${controls[0].name}" was found; whether it pauses that content is for the reviewer.`);
  }
  return makeFinding(
    rule,
    m.width,
    "fail",
    `Content moves for more than ${seconds(max)} s and the page has no control named pause, stop or hide.`,
    listed(list.map((x) => `${x.selector ?? `the box at ${x.box.x}, ${x.box.y}`} moved from ${x.firstMs} to ${x.lastMs} ms`)),
  );
}

export const motionEvaluators = {
  "motion.micro-duration": microDuration,
  "motion.transition-duration": transitionDuration,
  "motion.easing": easing,
  "motion.properties": properties,
  "motion.sameness": sameness,
  "motion.reduced": reduced,
  "motion.long-frames": longFrames,
  "motion.layout-shift": layoutShift,
  "motion.settle": settle,
  "motion.banding": banding,
  "motion.flashes": flashes,
  "motion.moving": moving,
};

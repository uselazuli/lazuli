import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import { parse } from "yaml";
import * as timeline from "../src/measure/timeline.mjs";

// frames.js is a function expression taking the contrast library; composed and evaluated here with vm, as the
// analysis page will. runInThisContext keeps plain objects comparable with deepEqual.
const read = (p) => fs.readFile(new URL(p, import.meta.url), "utf8");
const contrastSource = await read("../src/measure/in-page/contrast.js");
const framesSource = await read("../src/measure/in-page/frames.js");
const contrast = vm.runInThisContext(contrastSource);
const { createAnalyzer, bandsOf } = vm.runInThisContext(`(${framesSource})(${contrastSource})`);

// Flash values come from the stub rules (copied there from the WCAG definition), never from this file.
const stubs = parse(await read("../scripts/stub-rules/motion.yaml"));
const stub = (id) => stubs.find((r) => r.measure === id);
const { maxFlashes, ...flashKeys } = stub("motion.flashes").threshold;
const FLASH = flashKeys;

// Synthetic RGBA images.
function image(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}
const fill = (w, h, rgb) => image(w, h, () => rgb);
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

const OPTIONS = {
  scale: 0.5,
  loadMs: 0,
  quietMs: timeline.QUIET_MS,
  cellPx: timeline.CELL_PX,
  pixelNoise: timeline.PIXEL_NOISE,
  minMovingSeconds: timeline.MIN_MOVING_SECONDS,
  maxMovingMs: stub("motion.moving").threshold.maxMovingMs,
  flash: null,
  filmOffsets: timeline.FILM_OFFSETS_MS,
  maxShiftPx: timeline.MAX_SHIFT_PX,
};
const analyze = (frames, options = {}) => {
  const a = createAnalyzer({ ...OPTIONS, ...options });
  for (const [img, t] of frames) a.push(img, t);
  return a.result();
};

test("definition constants are pinned (definitions, not cutoffs)", () => {
  assert.deepEqual(
    {
      LOAD_WINDOW_MS: timeline.LOAD_WINDOW_MS,
      QUIET_MS: timeline.QUIET_MS,
      FRAME_SCALE: timeline.FRAME_SCALE,
      PIXEL_NOISE: timeline.PIXEL_NOISE,
      CELL_PX: timeline.CELL_PX,
      MIN_MOVING_SECONDS: timeline.MIN_MOVING_SECONDS,
      BAND_LEVELS: timeline.BAND_LEVELS,
      FILM_OFFSETS_MS: timeline.FILM_OFFSETS_MS,
      SHIFT_GAP_MS: timeline.SHIFT_GAP_MS,
      SHIFT_WINDOW_MS: timeline.SHIFT_WINDOW_MS,
      SCROLL_SETTLE_MS: timeline.SCROLL_SETTLE_MS,
      MAX_SHIFT_PX: timeline.MAX_SHIFT_PX,
      TIMING_TOLERANCE_MS: timeline.TIMING_TOLERANCE_MS,
      ANALYSIS_CAP_MS: timeline.ANALYSIS_CAP_MS,
      MOTION_CAP_MS: timeline.MOTION_CAP_MS,
      PAUSE_WORDS: timeline.PAUSE_WORDS,
    },
    {
      LOAD_WINDOW_MS: 7000,
      QUIET_MS: 1500,
      FRAME_SCALE: 0.5,
      PIXEL_NOISE: 2,
      CELL_PX: 16,
      MIN_MOVING_SECONDS: 3,
      BAND_LEVELS: 3,
      FILM_OFFSETS_MS: [0, 100, 200, 400, 800, 1600],
      SHIFT_GAP_MS: 1000,
      SHIFT_WINDOW_MS: 5000,
      SCROLL_SETTLE_MS: 500,
      MAX_SHIFT_PX: 48,
      TIMING_TOLERANCE_MS: 50,
      ANALYSIS_CAP_MS: 30000,
      MOTION_CAP_MS: 90000,
      PAUSE_WORDS: ["pause", "pausar", "stop", "parar", "pare", "hide", "ocultar", "esconder"],
    },
  );
});

test("the stub carries the twelve motion measures with the fixed cutoffs and the flash definition values", () => {
  assert.deepEqual(
    Object.fromEntries(stubs.map((r) => [r.measure, r.threshold ?? null])),
    {
      "motion.micro-duration": { maxMs: 400 },
      "motion.transition-duration": { maxMs: 1000 },
      "motion.easing": null,
      "motion.properties": null,
      "motion.sameness": { minEntrances: 3 },
      "motion.reduced": null,
      "motion.long-frames": { maxFrameMs: 100 },
      "motion.layout-shift": { maxShift: 0.1 },
      "motion.settle": { maxSettleMs: 1000 },
      "motion.banding": { maxBandPx: 32 },
      "motion.flashes": { maxFlashes: 3, maxDarkLuma: 0.8, minLumaChange: 0.1, minAreaShare: 0.25, fieldWidth: 341, fieldHeight: 256, redRatio: 0.8, redChange: 0.2 },
      "motion.moving": { maxMovingMs: 5000 },
    },
  );
  assert.deepEqual(stubs.filter((r) => r.origin === "norm").map((r) => r.measure), ["motion.flashes", "motion.moving"]);
});

test("identical frames are no change", () => {
  const r = analyze([[fill(64, 64, WHITE), 0], [fill(64, 64, WHITE), 100], [fill(64, 64, WHITE), 200]]);
  assert.equal(r.count, 3);
  assert.deepEqual(r.changedAt, []);
  assert.equal(r.changeIntervalMs, null);
  assert.deepEqual(r.settle, { lastChangeMs: 0, unsettled: false, ignoredAreas: 0 });
  assert.deepEqual(r.moving, []);
  assert.equal(r.flashes, null);
});

test("a change of 2 levels is noise and 3 is a change", () => {
  const base = fill(64, 64, [100, 100, 100]);
  const two = image(64, 64, (x, y) => (x === 5 && y === 5 ? [102, 100, 100] : [100, 100, 100]));
  const three = image(64, 64, (x, y) => (x === 5 && y === 5 ? [100, 100, 97] : [100, 100, 100]));
  assert.deepEqual(analyze([[base, 0], [two, 100]]).changedAt, []);
  assert.deepEqual(analyze([[base, 0], [three, 100]]).changedAt, [100]);
});

test("a cell changing every 100 ms for 6 s moves, and a cell changing at 200 and 5300 ms does not", () => {
  // Frame 64 by 64 at scale 0.5 (cells of 16 frame px). Cell (1, 1) toggles every 100 ms up to 6000 ms;
  // cell (3, 0) changes at 200 and at 5300 ms only.
  const frames = [];
  for (let t = 0; t <= 6000; t += 100) {
    const on = (t / 100) % 2 === 1;
    const late = t >= 200 && t < 5300 ? 1 : t >= 5300 ? 2 : 0;
    frames.push([
      image(64, 64, (x, y) => {
        if (x >= 16 && x < 32 && y >= 16 && y < 32) return on ? BLACK : WHITE;
        if (x >= 48 && y < 16) return late === 0 ? WHITE : late === 1 ? [200, 200, 200] : BLACK;
        return WHITE;
      }),
      t,
    ]);
  }
  const r = analyze(frames);
  assert.equal(r.moving.length, 1);
  assert.deepEqual(r.moving[0], { box: { x: 32, y: 32, width: 32, height: 32 }, firstMs: 100, lastMs: 6000, seconds: 7 });
});

test("settle is the last non-moving change after load", () => {
  // loadMs 1000: a change at 500 is before load, at 1800 after; then still until 4000.
  const a = fill(64, 64, WHITE);
  const b = image(64, 64, (x, y) => (x < 8 && y < 8 ? BLACK : WHITE));
  const c = image(64, 64, (x, y) => (x < 8 && y < 8 ? BLACK : x > 40 && y > 40 ? [10, 200, 10] : WHITE));
  const frames = [[a, 0], [b, 500], [b, 1000], [c, 1800], [c, 4000]];
  assert.deepEqual(analyze(frames, { loadMs: 1000 }).settle, { lastChangeMs: 800, unsettled: false, ignoredAreas: 0 });
  // The same, recording ending 1000 ms after the change: within QUIET_MS, so unsettled.
  assert.deepEqual(analyze(frames.slice(0, 4).concat([[c, 2800]]), { loadMs: 1000 }).settle, { lastChangeMs: 800, unsettled: true, ignoredAreas: 0 });
  // The change at 1800 (frame px 41 to 63, CSS px 82 to 128) inside a box given as an area that keeps moving
  // is left out of settle, and the box is counted; a box that meets no changed cell is not.
  const a2 = createAnalyzer({ ...OPTIONS, loadMs: 1000 });
  for (const [img, t] of frames) a2.push(img, t);
  assert.deepEqual(a2.result({ settleIgnore: [{ x: 80, y: 80, width: 48, height: 48 }, { x: 0, y: 64, width: 16, height: 16 }] }).settle, { lastChangeMs: 0, unsettled: false, ignoredAreas: 1, allLeftOut: true });
});

// The reading as the measurer takes it: the moving content found first is given back as the areas left out.
function settleLikeMeasurer(frames, options = {}) {
  const a = createAnalyzer({ ...OPTIONS, ...options });
  for (const [img, t] of frames) a.push(img, t);
  const first = a.result();
  return a.result({ settleIgnore: first.moving.map((x) => x.box) }).settle;
}

test("settle counts moving content as left out: a full-view loop leaves nothing compared", () => {
  // Every cell of the 64 by 64 frame toggles every 250 ms for 8 s (loadMs 1000).
  const frames = [];
  for (let t = 0; t <= 8000; t += 250) frames.push([fill(64, 64, (t / 250) % 2 === 1 ? BLACK : WHITE), t]);
  const settle = settleLikeMeasurer(frames, { loadMs: 1000 });
  assert.equal(settle.allLeftOut, true, JSON.stringify(settle));
  assert.ok(settle.ignoredAreas >= 1, JSON.stringify(settle));
});

test("settle counts moving content as left out: a loop plus one late static change reads the change and names the areas", () => {
  // Cell (1, 1) toggles every 250 ms for 8 s; cell (3, 0) changes once at 1800 ms.
  const frames = [];
  for (let t = 0; t <= 8000; t += 250) {
    const on = (t / 250) % 2 === 1;
    frames.push([image(64, 64, (x, y) => {
      if (x >= 16 && x < 32 && y >= 16 && y < 32) return on ? BLACK : WHITE;
      if (x >= 48 && y < 16) return t >= 1800 ? BLACK : WHITE;
      return WHITE;
    }), t]);
  }
  const settle = settleLikeMeasurer(frames, { loadMs: 1000 });
  assert.equal(settle.allLeftOut, undefined, JSON.stringify(settle));
  assert.equal(settle.lastChangeMs, 1000, JSON.stringify(settle));
  assert.ok(settle.ignoredAreas >= 1, JSON.stringify(settle));
});

test("frames that change in a row give changeIntervalMs and stillness between changes does not", () => {
  const w = fill(64, 64, WHITE);
  const k = fill(64, 64, BLACK);
  // Changes at 100, 140, 180 in a row (intervals 40), then stillness, then one change at 2000.
  const r = analyze([[w, 0], [k, 100], [w, 140], [k, 180], [k, 1000], [w, 2000]]);
  assert.deepEqual(r.changedAt, [100, 140, 180, 2000]);
  assert.equal(r.changeIntervalMs, 40);
  // Changes only ever separated by still frames: no interval.
  assert.equal(analyze([[w, 0], [k, 100], [k, 200], [w, 300], [w, 400]]).changeIntervalMs, null);
});

test("full-frame black and white every 100 ms is 5 flashes in a second", () => {
  const frames = [];
  for (let t = 0; t <= 2000; t += 100) frames.push([fill(200, 150, (t / 100) % 2 ? BLACK : WHITE), t]);
  const r = analyze(frames, { flash: FLASH });
  assert.equal(r.flashes.maxPerSecond, 5);
  assert.equal(r.flashes.at, 200);
  assert.equal(r.flashes.events.length, 20);
  assert.deepEqual(r.flashes.events.slice(0, 2), [{ t: 100, sign: -1, red: false }, { t: 200, sign: 1, red: false }]);
  assert.ok(r.flashes.maxPerSecond > maxFlashes);
});

test("a transition spread over two frames is one transition: two flashes a second read 2", () => {
  // Every 500 ms: black, gray at +50, white at +100, gray at +300, black at +350. Each step is 0.1 or more,
  // but the rise and the fall are one transition each (peak to valley); one rise and one fall make one flash.
  const GRAY = [128, 128, 128];
  const frames = [];
  for (let s = 0; s < 2000; s += 500) {
    frames.push([fill(200, 150, BLACK), s], [fill(200, 150, GRAY), s + 50], [fill(200, 150, WHITE), s + 100], [fill(200, 150, GRAY), s + 300], [fill(200, 150, BLACK), s + 350]);
  }
  const r = analyze(frames, { flash: FLASH });
  assert.deepEqual(r.flashes.events.slice(0, 4), [{ t: 50, sign: 1, red: false }, { t: 300, sign: -1, red: false }, { t: 550, sign: 1, red: false }, { t: 800, sign: -1, red: false }]);
  assert.equal(r.flashes.maxPerSecond, 2);
});

test("a 4 Hz flicker between luminance 0.2 and 0.5 in small frame steps is counted", () => {
  // Full field, 60 frames a second; every frame step is under minLumaChange, the swing is 0.3.
  const levels = [...Array(256).keys()];
  const grayFor = (L) => levels.reduce((best, v) => (Math.abs(contrast.lum({ r: v, g: v, b: v }) - L) < Math.abs(contrast.lum({ r: best, g: best, b: best }) - L) ? v : best), 0);
  const frames = [];
  let prevL = null;
  for (let i = 0; i <= 120; i++) {
    const t = (i * 1000) / 60;
    const v = grayFor(0.35 + 0.15 * Math.sin((2 * Math.PI * 4 * t) / 1000));
    const L = contrast.lum({ r: v, g: v, b: v });
    if (prevL !== null) assert.ok(Math.abs(L - prevL) < FLASH.minLumaChange, `step at ${t}`);
    prevL = L;
    frames.push([fill(200, 150, [v, v, v]), t]);
  }
  const r = analyze(frames, { flash: FLASH });
  assert.equal(r.flashes.maxPerSecond, 4);
  assert.equal(r.flashes.inPlace.maxPerSecond, 4);
});

// Moving content and concurrency. Frames 400 by 300 frame px at scale 0.5 unless said.
const PAGE = [235, 235, 235];
// A text-like strip: dark glyph blocks on the page color, repeating every `period` px, h px tall.
const glyph = (x, y, period) => {
  const u = ((x % period) + period) % period;
  const word = Math.floor(u / 40) % 5;
  return (u % 40) < 28 && (u % 7) < 5 && y % 12 < 9 && word !== 4 ? [30, 30, 30] : PAGE;
};
const ticker = (heightCss, speedCss, fps, seconds) => {
  const top = 100;
  const h = heightCss / 2;
  const frames = [];
  for (let i = 0; i <= seconds * fps; i++) {
    const t = (i * 1000) / fps;
    const shift = Math.round(((speedCss / 2) * t) / 1000);
    frames.push([image(400, 300, (x, y) => (y >= top && y < top + h ? glyph(x + shift, y - top, 400) : PAGE)), t]);
  }
  return frames;
};

test("full field 5 Hz reads 5 and a 4 Hz half-field square reads 4, in place", () => {
  const full = [];
  for (let t = 0; t <= 2000; t += 100) full.push([fill(400, 300, (t / 100) % 2 ? BLACK : WHITE), t]);
  const a = analyze(full, { flash: FLASH }).flashes;
  assert.equal(a.maxPerSecond, 5);
  assert.equal(a.inPlace.maxPerSecond, 5);
  const half = [];
  for (let t = 0; t <= 2000; t += 125) half.push([image(400, 300, (x) => (x < 200 && (t / 125) % 2 ? BLACK : WHITE)), t]);
  const b = analyze(half, { flash: FLASH }).flashes;
  assert.equal(b.maxPerSecond, 4);
  assert.equal(b.inPlace.maxPerSecond, 4);
  // The box of the closing cells, in CSS px, rounded out to whole cells (200 frame px is 12.5 cells).
  assert.deepEqual(b.closings[0].box, { x: 0, y: 0, width: 416, height: 600 });
  assert.equal(b.closings[0].moved, false);
});

test("a 96 px text ticker at 120 px a second reads no flash", () => {
  const r = analyze(ticker(96, 120, 30, 3), { flash: FLASH }).flashes;
  assert.equal(r.maxPerSecond, 0);
});

test("a 192 px ticker at 240 px a second does not fail (0 or check by eye)", () => {
  const r = analyze(ticker(192, 240, 30, 3), { flash: FLASH }).flashes;
  assert.ok(r.inPlace.maxPerSecond <= maxFlashes, JSON.stringify({ all: r.maxPerSecond, inPlace: r.inPlace.maxPerSecond }));
});

test("a band 28 frame px tall over 3 cell rows flashing in place is under the share (changed pixels, not whole cells)", () => {
  // 28 by 400 frame px is 11200 px, but inside a field window of 176 frame px it is 4928, under 25% of
  // 171 by 128 (5472); whole cells would count 3 rows of 16 px, 8448.
  const frames = [];
  for (let t = 0; t <= 2000; t += 100) frames.push([image(400, 300, (x, y) => (y >= 10 && y < 38 && (t / 100) % 2 ? BLACK : WHITE)), t]);
  assert.equal(analyze(frames, { flash: FLASH }).flashes.maxPerSecond, 0);
});

test("a carousel sliding one slide in 600 ms every 2 s does not fail (0 or check by eye)", () => {
  // Three photo-like slides of 400 frame px, eased in and out, 60 frames a second, 6 s.
  const slide = (k, x, y) => {
    if (k === 0) return [(x * 3 + y) % 256, (x + y * 2) % 200, 120];
    if (k === 1) return Math.floor(x / 24 + y / 24) % 2 ? [200, 60, 40] : [30, 90, 160];
    return [Math.floor((Math.sin(x / 17) + 1) * 100), Math.floor((Math.cos(y / 11) + 1) * 110), 70];
  };
  const frames = [];
  for (let i = 0; i <= 360; i++) {
    const t = (i * 1000) / 60;
    const cycle = Math.floor(t / 2000);
    const into = t - cycle * 2000;
    const p = into < 600 ? (1 - Math.cos((Math.PI * into) / 600)) / 2 : 1;
    const offset = Math.round((cycle + p) * 400);
    frames.push([image(400, 300, (x, y) => {
      const pos = x + offset;
      return slide(Math.floor(pos / 400) % 3, pos % 400, y);
    }), t]);
  }
  const r = analyze(frames, { flash: FLASH }).flashes;
  assert.ok(r.inPlace.maxPerSecond <= maxFlashes, JSON.stringify({ all: r.maxPerSecond, inPlace: r.inPlace.maxPerSecond }));
  // With no movement reading (a shift search of 0 px) the same slides read as a fail.
  assert.ok(analyze(frames, { flash: FLASH, maxShiftPx: 0 }).flashes.inPlace.maxPerSecond > maxFlashes);
});

test("stripes and a checkerboard inverting in place at 5 Hz read 5 in place, not as movement", () => {
  // Full frame, 30 frames a second, inverting every 100 ms. An inverted periodic pattern equals itself moved
  // by half its period, so it must not be read as movement.
  const run = (paint) => {
    const frames = [];
    for (let i = 0; i <= 60; i++) {
      const t = (i * 1000) / 30;
      const on = Math.floor(t / 100) % 2 === 1;
      frames.push([image(400, 300, (x, y) => (paint(x, y) !== on ? BLACK : WHITE)), t]);
    }
    return analyze(frames, { flash: FLASH }).flashes;
  };
  for (const half of [16, 24, 32, 48]) {
    const stripes = run((x) => Math.floor(x / half) % 2 === 1);
    assert.equal(stripes.inPlace.maxPerSecond, 5, `stripes ${half * 2} CSS px`);
    const checker = run((x, y) => (Math.floor(x / half) + Math.floor(y / half)) % 2 === 1);
    assert.equal(checker.inPlace.maxPerSecond, 5, `checkerboard ${half * 2} CSS px`);
  }
});

test("a flashing square that also moves is still counted", () => {
  // inPlace may count it too (on frames where the inverted square dominates its bands no shift is found);
  // the inventory overlap is the guard for that, so only maxPerSecond is pinned here.
  // 180 by 140 frame px, black and white every 100 ms, sliding 2 frame px every 33 ms.
  const frames = [];
  for (let i = 0; i <= 60; i++) {
    const t = i * 33;
    const x0 = 40 + i * 2;
    const on = Math.floor(t / 100) % 2 === 1;
    frames.push([image(400, 300, (x, y) => (x >= x0 && x < x0 + 180 && y >= 80 && y < 220 ? (on ? BLACK : WHITE) : [128, 128, 128])), t]);
  }
  const r = analyze(frames, { flash: FLASH }).flashes;
  assert.ok(r.maxPerSecond > maxFlashes, String(r.maxPerSecond));
});

// Per closing: cells that moved or meet a mover box are left out of a closing, and
// it stays in place only when the rest still covers the flash area.
test("a flashing square given as a mover is not in place, a full field beside a mover box still is", () => {
  const square = [];
  for (let t = 0; t <= 2000; t += 100) {
    const on = (t / 100) % 2 === 1;
    square.push([image(400, 300, (x, y) => (x >= 40 && x < 220 && y >= 80 && y < 220 ? (on ? BLACK : WHITE) : [128, 128, 128])), t]);
  }
  const alone = analyze(square, { flash: FLASH }).flashes;
  assert.ok(alone.inPlace.maxPerSecond > maxFlashes, String(alone.inPlace.maxPerSecond));
  // The square's box in CSS px (scale 0.5), as an inventory would give it.
  const mover = { x: 80, y: 160, width: 360, height: 280 };
  const a = createAnalyzer({ ...OPTIONS, flash: FLASH });
  for (const [img, t] of square) a.push(img, t);
  const given = a.result({ movers: [mover] }).flashes;
  assert.equal(given.maxPerSecond, alone.maxPerSecond);
  assert.equal(given.inPlace.maxPerSecond, 0);
  assert.ok(given.closings.every((c) => c.inPlace === false));
  // A full field flashing with a mover box over one strip of it: the rest is still a flash of the field.
  const full = [];
  for (let t = 0; t <= 2000; t += 100) full.push([fill(400, 300, (t / 100) % 2 ? BLACK : WHITE), t]);
  const b = createAnalyzer({ ...OPTIONS, flash: FLASH });
  for (const [img, t] of full) b.push(img, t);
  const strip = b.result({ movers: [{ x: 0, y: 200, width: 800, height: 64 }] }).flashes;
  assert.equal(strip.inPlace.maxPerSecond, 5);
});

test("a slow flicker whose every frame step is within PIXEL_NOISE is read", () => {
  // 2 Hz between luminance 0.68 and 0.80 (darker side under 0.80), 60 frames a second.
  const levels = [...Array(256).keys()];
  const grayFor = (L) => levels.reduce((best, v) => (Math.abs(contrast.lum({ r: v, g: v, b: v }) - L) < Math.abs(contrast.lum({ r: best, g: best, b: best }) - L) ? v : best), 0);
  const frames = [];
  let prevV = null;
  for (let i = 0; i <= 150; i++) {
    const t = (i * 1000) / 60;
    const v = grayFor(0.74 + 0.06 * Math.sin((2 * Math.PI * 2 * t) / 1000));
    if (prevV !== null) assert.ok(Math.abs(v - prevV) <= timeline.PIXEL_NOISE, `step at ${t}`);
    prevV = v;
    frames.push([fill(200, 150, [v, v, v]), t]);
  }
  const r = analyze(frames, { flash: FLASH });
  assert.deepEqual(r.changedAt, []);
  // Two flashes a second; flash closings fall on 60 Hz frames, so a span can hold a third (483 and 517 ms
  // apart). Ignoring frames within pixelNoise would read 0.
  assert.ok(r.flashes.maxPerSecond >= 2 && r.flashes.maxPerSecond <= 3, String(r.flashes.maxPerSecond));
});

test("a textured card grid scrolled 450 px in 500 ms is not read for flashes, with the note", () => {
  // 400 by 300 frame px (scale 0.5); cards of 32 frame px, light and dark; the scroll runs 1000 to 1500 ms.
  const grid = (off) => image(400, 300, (x, y) => ((Math.floor(x / 32) + Math.floor((y + off) / 32)) % 2 ? [40, 40, 40] : [230, 230, 230]));
  const frames = [[grid(0), 0], [grid(0), 900]];
  for (let t = 1000; t <= 1500; t += 16) frames.push([grid(Math.round(((t - 1000) / 500) * 225)), t]);
  frames.push([grid(225), 1600], [grid(225), 2100], [grid(225), 3000]);
  const r = analyze(frames, { flash: FLASH, scrolls: [{ fromMs: 1000, toMs: 1500 }], scrollSettleMs: timeline.SCROLL_SETTLE_MS });
  assert.ok(r.flashes.maxPerSecond <= maxFlashes, String(r.flashes.maxPerSecond));
  assert.deepEqual(r.notes, ["Flashes are not read while the page scrolls."]);
  assert.equal(r.flashes.maxPerSecond, 0);
  // Read with no scroll window, the movement reading still keeps the scroll from failing.
  assert.ok(analyze(frames, { flash: FLASH }).flashes.inPlace.maxPerSecond <= maxFlashes);
  assert.deepEqual(analyze([[grid(0), 0], [grid(0), 100]], { flash: FLASH }).notes, []);
});

test("900 large red frames analyze well under the analysis cap", () => {
  // Bound: 15000 ms of CPU time, half of ANALYSIS_CAP_MS of 30000 ms (decoding needs the other
  // half). CPU time of this test process (node:test runs each file in its own process), not wall clock, so a
  // loaded machine does not fail it; a measurement tolerance, not a rule cutoff.
  const red = fill(720, 450, [255, 0, 0]);
  const dark = fill(720, 450, [90, 0, 0]);
  const black = fill(720, 450, BLACK);
  const seq = [red, black, red, dark];
  const a = createAnalyzer({ ...OPTIONS, flash: FLASH });
  const start = process.cpuUsage();
  for (let i = 0; i < 900; i++) a.push(seq[i % 4], i * 16);
  const r = a.result();
  const used = process.cpuUsage(start);
  const ms = (used.user + used.system) / 1000;
  assert.ok(r.flashes.maxPerSecond > maxFlashes);
  assert.ok(ms < 15000, `${Math.round(ms)} ms`);
});

test("touching moving cells merge into one box", () => {
  // Cells (0, 0) and (1, 0) toggle every 100 ms for 6 s: one box 32 frame px wide, 64 CSS px.
  const frames = [];
  for (let t = 0; t <= 6000; t += 100) {
    const on = (t / 100) % 2 === 1;
    frames.push([image(64, 64, (x, y) => (x < 32 && y < 16 && on ? BLACK : WHITE)), t]);
  }
  assert.deepEqual(analyze(frames).moving.map((m) => m.box), [{ x: 0, y: 0, width: 64, height: 32 }]);
});

test("every 400 ms is at most 3", () => {
  const frames = [];
  for (let t = 0; t <= 4000; t += 400) frames.push([fill(200, 150, (t / 400) % 2 ? BLACK : WHITE), t]);
  const r = analyze(frames, { flash: FLASH });
  // Flashes close every 800 ms, so a 1000 ms span holds 2.
  assert.equal(r.flashes.maxPerSecond, 2);
});

test("a luminance change just under the stub's minLumaChange is no transition and one just over is", () => {
  const gray = (v) => ({ r: v, g: v, b: v });
  const base = 100;
  let over = base + 1;
  while (contrast.lum(gray(over)) - contrast.lum(gray(base)) < FLASH.minLumaChange) over++;
  const under = over - 1;
  assert.ok(contrast.lum(gray(under)) - contrast.lum(gray(base)) < FLASH.minLumaChange);
  assert.ok(contrast.lum(gray(base)) < FLASH.maxDarkLuma);
  const pair = (v) => analyze([[fill(200, 150, [base, base, base]), 0], [fill(200, 150, [v, v, v]), 100]], { flash: FLASH }).flashes.events;
  assert.deepEqual(pair(under), []);
  assert.deepEqual(pair(over), [{ t: 100, sign: 1, red: false }]);
});

test("a 50 by 50 square toggling is under the area share", () => {
  // Field at scale 0.5 is 171 by 128 frame px; 2500 px is about 11 percent of it.
  const frames = [];
  for (let t = 0; t <= 1000; t += 100) {
    const on = (t / 100) % 2 === 1;
    frames.push([image(400, 300, (x, y) => (on && x >= 100 && x < 150 && y >= 100 && y < 150 ? BLACK : WHITE)), t]);
  }
  const r = analyze(frames, { flash: FLASH });
  assert.deepEqual(r.flashes.events, []);
  assert.equal(r.flashes.maxPerSecond, 0);
  assert.equal(r.flashes.at, null);
  // A square covering the whole field toggling the same way is a transition every frame.
  const big = [];
  for (let t = 0; t <= 1000; t += 100) {
    const on = (t / 100) % 2 === 1;
    big.push([image(400, 300, (x, y) => (on && x >= 100 && x < 280 && y >= 100 && y < 240 ? BLACK : WHITE)), t]);
  }
  assert.equal(analyze(big, { flash: FLASH }).flashes.events.length, 10);
  // Exactly the share of the field ("no more than" passes) is no transition; one cell more is one. A field of
  // 128 by 128 CSS px (64 frame px, 4 by 4 cells) makes the share a whole number of cells.
  const small = { ...FLASH, fieldWidth: 128, fieldHeight: 128 };
  const cells = (small.minAreaShare * 64 * 64) / (timeline.CELL_PX * timeline.CELL_PX);
  assert.ok(Number.isInteger(cells), "the share needs whole cells");
  const square = (rows) => analyze(
    [
      [fill(400, 300, WHITE), 0],
      [image(400, 300, (x, y) => (x < 2 * timeline.CELL_PX && y < rows * timeline.CELL_PX ? BLACK : WHITE)), 100],
    ],
    { flash: small },
  ).flashes.events;
  assert.deepEqual(square(cells / 2), []);
  assert.deepEqual(square(cells / 2 + 1), [{ t: 100, sign: -1, red: false }]);
});

test("red to black is a red transition", () => {
  const r = analyze([[fill(200, 150, [255, 0, 0]), 0], [fill(200, 150, BLACK), 100], [fill(200, 150, [255, 0, 0]), 200]], { flash: FLASH });
  const red = r.flashes.events.filter((e) => e.red);
  assert.deepEqual(red, [{ t: 100, sign: -1, red: true }, { t: 200, sign: 1, red: true }]);
  // Red and general transitions pair apart: one red flash and one general flash, so one in the second.
  assert.equal(r.flashes.maxPerSecond, 1);
  // A gray to a darker gray of the same chromaticity is never red.
  const g = analyze([[fill(200, 150, [200, 200, 200]), 0], [fill(200, 150, BLACK), 100]], { flash: FLASH });
  assert.deepEqual(g.flashes.events, [{ t: 100, sign: -1, red: false }]);
});

test("film picks the last frame at or before each offset", () => {
  const imgs = [0, 1, 2, 3, 4].map((i) => fill(8, 8, [i, i, i]));
  const r = analyze([[imgs[0], 950], [imgs[1], 1000], [imgs[2], 1150], [imgs[3], 1390], [imgs[4], 2700]], { loadMs: 1000, filmOffsets: [0, 100, 200, 400, 800, 1600] });
  assert.deepEqual(
    r.film.map((f) => [f.offset, f.t, f.frame === imgs[[950, 1000, 1150, 1390, 2700].indexOf(f.t)]]),
    [[0, 1000, true], [100, 1000, true], [200, 1150, true], [400, 1390, true], [800, 1390, true], [1600, 1390, true]],
  );
});

test("bands of 100 px one level apart read 100 px, 8 steps", () => {
  const img = image(800, 60, (x) => {
    const v = 0x10 + Math.floor(x / 100);
    return [v, v, v];
  });
  assert.deepEqual(bandsOf(img, { bandLevels: timeline.BAND_LEVELS }), { axis: "row", steps: 8, widestBandPx: 100, levelStep: 1 });
  // The same bands running down the element read on the columns.
  const down = image(60, 800, (x, y) => {
    const v = 0x10 + Math.floor(y / 100);
    return [v, v, v];
  });
  assert.equal(bandsOf(down, { bandLevels: timeline.BAND_LEVELS }).axis, "column");
});

test("0 to 255 over 256 px reads no band wider than 1 px", () => {
  const r = bandsOf(image(256, 40, (x) => [x, x, x]), { bandLevels: timeline.BAND_LEVELS });
  assert.equal(r.widestBandPx, 1);
  assert.equal(r.steps, 256);
});

test("a black to white edge is not a band", () => {
  assert.equal(bandsOf(image(200, 40, (x) => (x < 100 ? BLACK : WHITE)), { bandLevels: timeline.BAND_LEVELS }), null);
  assert.equal(bandsOf(image(300, 40, (x) => (x < 100 || x >= 200 ? BLACK : WHITE)), { bandLevels: timeline.BAND_LEVELS }), null);
  assert.equal(bandsOf(fill(100, 100, WHITE), { bandLevels: timeline.BAND_LEVELS }), null);
});

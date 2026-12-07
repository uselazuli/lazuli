// Evaluated as one function expression, (contrast) => ({ createAnalyzer, bandsOf }), where contrast is the value
// of in-page/contrast.js ({ lin, lum, ratio }); compose it as `(${framesSource})(${contrastSource})`. Plain
// script, no imports, no trailing semicolon. It runs in the motion analysis page and, in tests, under node:vm.
//
// Images are { width, height, data } with data as RGBA bytes (an ImageData). The library never decodes a PNG:
// Node has no decoder, so frames are decoded in the analysis page (createImageBitmap) and come
// here as raw pixels. push() keeps a reference to the image it is given (no copy): the caller must not change it.
//
// createAnalyzer(options) -> { push(img, t), result() }, frames pushed in time order, t in ms on the clock of
// options.loadMs. options.scrolls ([{ fromMs, toMs }], default none) and options.scrollSettleMs mark the
// scripted scrolls whose frames are not read for flashes; result().notes says so when any frame was left out.
// options.maxShiftPx bounds the movement the flash reading looks for. result().flashes = { events,
// maxPerSecond, at, inPlace: { maxPerSecond, at }, closings: { t, red, moved, box, inPlace }[] }: a closing is
// in place when its cells, less those where movement was found and those meeting result({ movers }) (boxes in
// CSS px of content the caller reads as moving), still cover the flash area; inPlace counts only those. box
// (CSS px) bounds every closing cell; moved says whether movement was found in any of them.
// bandsOf(img, { bandLevels }) reads the bands of one gradient shot.
(contrast) => {
  // Relative luminance through per-channel tables built from contrast.lum (it is a weighted sum of the
  // linearized channels), so no per-pixel pow and no object per pixel.
  const LR = new Float64Array(256);
  const LG = new Float64Array(256);
  const LB = new Float64Array(256);
  const LIN = new Float64Array(256);
  for (let v = 0; v < 256; v++) {
    LR[v] = contrast.lum({ r: v, g: 0, b: 0 });
    LG[v] = contrast.lum({ r: 0, g: v, b: 0 });
    LB[v] = contrast.lum({ r: 0, g: 0, b: v });
    LIN[v] = contrast.lin(v);
  }

  // CIE 1976 UCS chromaticity (u', v') of an sRGB color: linear sRGB to CIE XYZ (the sRGB matrix of
  // IEC 61966-2-1, standard colorimetry, not a WCAG value), then u' = 4X / (X + 15Y + 3Z), v' = 9Y / (same).
  // Black has no chromaticity (0 / 0); our reading gives it the chromaticity of white (D65), so a change to or
  // from black is read as a change to or from neutral.
  // Colors are whole sRGB levels (a cell's mean color is rounded first); u'v' is cached per color, one
  // object per distinct color and none per pixel.
  const UV = new Map();
  const uvOf = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let hit = UV.get(key);
    if (hit === undefined) {
      const R = LIN[r];
      const G = LIN[g];
      const B = LIN[b];
      const X = 0.4124 * R + 0.3576 * G + 0.1805 * B;
      const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      const Z = 0.0193 * R + 0.1192 * G + 0.9505 * B;
      const d = X + 15 * Y + 3 * Z;
      hit = d > 0 ? { u: (4 * X) / d, v: (9 * Y) / d } : null;
      UV.set(key, hit);
    }
    return hit ?? uvOf(255, 255, 255);
  };
  const NO_UV = { u: 0, v: 0 };
  // R / (R + G + B) on the captured sRGB channel values (our reading: the definition does not say encoded or
  // linear values); 0 for black, which is not a saturated red.
  const redShare = (r, g, b) => {
    const s = r + g + b;
    return s > 0 ? r / s : 0;
  };

  const median = (xs) => {
    if (xs.length === 0) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  // The largest sum of weights inside any ww by wh window of a w by h grid, by a summed-area table.
  const windowMax = (mask, w, h, ww, wh) => {
    const W = w + 1;
    const sat = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += mask[y * w + x];
        sat[(y + 1) * W + x + 1] = sat[y * W + x + 1] + row;
      }
    }
    let best = 0;
    for (let y = 0; y + wh <= h; y++) {
      for (let x = 0; x + ww <= w; x++) {
        const s = sat[(y + wh) * W + x + ww] - sat[y * W + x + ww] - sat[(y + wh) * W + x] + sat[y * W + x];
        if (s > best) best = s;
      }
    }
    return best;
  };

  // Flashes as WCAG 2.2 "general flash and red flash thresholds" and Understanding 2.3.1 read
  // (https://www.w3.org/TR/WCAG22/ and https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html,
  // opened while these rules were written; values come in through `flash` from rule data, never from this file):
  // - transition: the change between adjacent peaks and valleys of relative luminance over time (Note 2). Each
  //   cell of cellPx frame px keeps the luminance of its last peak or valley (the mean relative luminance of
  //   its pixels); a general transition is counted when the swing from that extreme reaches minLumaChange
  //   ("10% or more of the maximum relative luminance") with the darker side below maxDarkLuma ("below
  //   0.80"), and the extreme then resets to the current value. Small per-frame steps add up, also steps
  //   within pixelNoise (every frame is read); a blink eased over two frames is one transition;
  // - red transition: one state with R / (R + G + B) of redRatio or more ("greater than or equal to 0.8") and a
  //   difference between the states of more than redChange in CIE 1976 u'v' ("more than 0.2"), read on the
  //   cell's mean color against its color at the last red transition. The page gives no luminance floor for a
  //   red state (the 0.80 darker condition belongs to the general flash only), so none is applied; a dark red
  //   is a red state;
  // - flash: a pair of opposing transitions of the same cell (an increase then a decrease, or the reverse); a
  //   transition that closes a flash never opens the next;
  // - area, concurrent ("the combined area of flashes occurring concurrently"): a frame closes a flash of the
  //   field when the pixels of the cells closing a flash in that frame cover more than minAreaShare of some
  //   field ("no more than ... 25% of any 10 degree visual field" passes); a cell counts its pixels that
  //   changed by more than pixelNoise since its last extreme, not its whole area. maxPerSecond is the most such
  //   frames in a half-open span [s, s + 1000). The field is 341 by 256 px at the 1024 by 768 reference;
  //   Understanding 2.3.1 substitutes CSS pixels, so it is read as fieldWidth by fieldHeight CSS px of the
  //   recorded viewport, times `scale` in frame px, rounded (our reading that this applies at any viewport
  //   width); the window is that field rounded to whole cells, against the field area in px.
  // Movement is not flashing (our reading: a translation is not a change of luminance in place). Per band of
  // one cell row the horizontal shift, and per band of one cell column the vertical shift, of up to maxShiftPx
  // is estimated from the luminance profiles of the band in the previous and the current frame; a shift is
  // taken when it explains the changed part of the profile to within minLumaChange per pixel. A changed cell
  // whose mean luminance (and, near a red state, u'v') matches the previous frame moved by its band's shift
  // within minLumaChange (and redChange) moved: no transition, its extremes restart from the current frame.
  // A flash closed by cells where a shift was found since their last flash is marked `moved`: the flashes
  // reading keeps inPlace apart (closings that are a flash of the field without those cells and without the
  // caller's movers), so a flash count that involves movement can be sent to the reviewer instead of failing. Frames inside a scripted scroll (options.scrolls, plus
  // scrollSettleMs after each) are not read for flashes and the cells restart after it.
  // Our reading beyond the pages: general and red flashes are counted apart and the larger count is reported
  // (a red transition pairs only with a red one); a red transition's sign is plus toward the saturated red
  // state and minus away from it. The exception for a fine balanced pattern (white noise, a checkerboard under
  // 0.1 degree, about 3.4 CSS px by the page's 341 px per 10 degrees) is not applied as such, but the cell mean
  // cancels any balanced inversion inside one cell (cellPx / scale CSS px, 32 at scale 0.5), so balanced
  // patterns up to that size read as no flash, wider than the exception (a false pass the MR12 text states). A
  // frame of another size restarts the cells and drops the flashes read before it.
  const createAnalyzer = (o) => {
    let prev = null;
    let prevChanged = false;
    let prevT = null;
    let lastT = null;
    let count = 0;
    const changedAt = [];
    const intervals = [];
    const film = o.filmOffsets.map((offset) => ({ offset, t: null, frame: null }));
    const events = [];
    const closings = [];
    const closingCells = [];
    // Cells of the first frame's size: first and last change time and the distinct whole seconds changed in.
    let grid = null;
    // The cells changed beyond pixelNoise between the previous frame and this one (grid geometry), or null.
    let hit = null;

    const push = (img, t) => {
      count++;
      for (const f of film) {
        if (t <= o.loadMs + f.offset) {
          f.t = t;
          f.frame = img;
        }
      }
      let changed = false;
      hit = null;
      if (prev !== null) {
        if (prev.width !== img.width || prev.height !== img.height) {
          // A frame of another size is a change of the whole frame; it is not compared pixel by pixel.
          changed = true;
        } else {
          changed = compare(prev, img, t);
        }
        if (changed) {
          changedAt.push(t);
          if (prevChanged) intervals.push(t - prevT);
        }
      } else {
        const cols = Math.ceil(img.width / o.cellPx);
        const rows = Math.ceil(img.height / o.cellPx);
        grid = { cols, rows, width: img.width, height: img.height, first: new Float64Array(cols * rows).fill(NaN), last: new Float64Array(cols * rows).fill(NaN), seconds: new Array(cols * rows).fill(null) };
      }
      if (o.flash) {
        if (inScroll(t)) {
          skipped++;
          restart = true;
        } else {
          readFlash(img, t);
        }
      }
      prev = img;
      prevChanged = changed;
      prevT = t;
      lastT = t;
    };

    const compare = (a, b, t) => {
      const { width: w, height: h } = b;
      const A = a.data;
      const B = b.data;
      const noise = o.pixelNoise;
      const sameGrid = grid !== null && grid.width === w && grid.height === h;
      const cellHit = sameGrid ? new Uint8Array(grid.cols * grid.rows) : null;
      let any = false;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (Math.abs(B[i] - A[i]) <= noise && Math.abs(B[i + 1] - A[i + 1]) <= noise && Math.abs(B[i + 2] - A[i + 2]) <= noise) continue;
          any = true;
          if (cellHit) cellHit[((y / o.cellPx) | 0) * grid.cols + ((x / o.cellPx) | 0)] = 1;
        }
      }
      if (any && cellHit) {
        const second = Math.floor(t / 1000);
        for (let c = 0; c < cellHit.length; c++) {
          if (!cellHit[c]) continue;
          if (Number.isNaN(grid.first[c])) grid.first[c] = t;
          grid.last[c] = t;
          (grid.seconds[c] ??= new Set()).add(second);
        }
        hit = cellHit;
      }
      return any;
    };

    // Flash cells (see the definition comment above). fl is made on the first frame read for flashes.
    let fl = null;
    let skipped = 0;
    let restart = true;
    const inScroll = (t) => (o.scrolls ?? []).some((s) => t >= s.fromMs && t <= s.toMs + (o.scrollSettleMs ?? 0));
    const makeFlashCells = (w, h) => {
      const f = o.flash;
      const cols = Math.ceil(w / o.cellPx);
      const rows = Math.ceil(h / o.cellPx);
      const n = cols * rows;
      const fw = Math.max(1, Math.round(f.fieldWidth * o.scale));
      const fh = Math.max(1, Math.round(f.fieldHeight * o.scale));
      return {
        w, h, cols, rows, n,
        needed: f.minAreaShare * fw * fh,
        wc: Math.min(cols, Math.max(1, Math.round(fw / o.cellPx))),
        hc: Math.min(rows, Math.max(1, Math.round(fh / o.cellPx))),
        area: new Float64Array(n),
        sumL: new Float64Array(n), sumR: new Float64Array(n), sumG: new Float64Array(n), sumB: new Float64Array(n),
        // Luminance profiles: per cell row a column profile (w), per cell column a row profile (h); this frame's
        // and the previous one's.
        hprof: new Float64Array(rows * w), vprof: new Float64Array(cols * h),
        hprev: new Float64Array(rows * w), vprev: new Float64Array(cols * h),
        hshift: new Int32Array(rows), vshift: new Int32Array(cols),
        // General: last extreme, its sign (0 before the first transition) and the low and high seen before it.
        ext: new Float64Array(n), sign: new Int8Array(n), lo: new Float64Array(n), hi: new Float64Array(n), open: new Uint8Array(n),
        // Red: color at the last red transition, whether it was a saturated red, its red share, sign, open flash.
        ru: new Float64Array(n), rv: new Float64Array(n), rred: new Uint8Array(n), rshare: new Float64Array(n), rsign: new Int8Array(n), ropen: new Int8Array(n),
        // The cell's pixels at its last extreme (RGB), and whether a shift was found since its last flash.
        snap: new Uint8Array(w * h * 3), moved: new Uint8Array(n),
      };
    };
    const cellBounds = (c) => {
      const cx = c % fl.cols;
      const cy = (c - cx) / fl.cols;
      return [cx * o.cellPx, cy * o.cellPx, Math.min((cx + 1) * o.cellPx, fl.w), Math.min((cy + 1) * o.cellPx, fl.h)];
    };
    const snapshot = (c, D) => {
      const [x0, y0, x1, y1] = cellBounds(c);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = y * fl.w + x;
          fl.snap[p * 3] = D[p * 4];
          fl.snap[p * 3 + 1] = D[p * 4 + 1];
          fl.snap[p * 3 + 2] = D[p * 4 + 2];
        }
      }
    };
    // Pixels of the cell changed by more than pixelNoise since its last extreme (the area the cell flashes
    // with), counted while the snapshot takes the current pixels: one pass.
    const changedSinceAndSnap = (c, D) => {
      const [x0, y0, x1, y1] = cellBounds(c);
      const noise = o.pixelNoise;
      const S = fl.snap;
      let k = 0;
      for (let y = y0; y < y1; y++) {
        for (let p = y * fl.w + x0, end = y * fl.w + x1; p < end; p++) {
          const i = p * 4;
          const j = p * 3;
          const r = D[i], g = D[i + 1], b = D[i + 2];
          if (Math.abs(r - S[j]) > noise || Math.abs(g - S[j + 1]) > noise || Math.abs(b - S[j + 2]) > noise) k++;
          S[j] = r;
          S[j + 1] = g;
          S[j + 2] = b;
        }
      }
      return k;
    };
    // The shift (of up to maxShiftPx) that best explains the changed part of a band profile, or 0 when none
    // explains it to within minLumaChange per pixel. len: profile length; depth: pixels summed per entry.
    const bandShift = (cur, prv, off, len, depth) => {
      const changedPos = [];
      let mn = Infinity;
      let mx = -Infinity;
      for (let x = 0; x < len; x++) {
        const v = cur[off + x];
        if (v < mn) mn = v;
        if (v > mx) mx = v;
        if (Math.abs(v - prv[off + x]) > 1e-9) changedPos.push(x);
      }
      // Nothing changed, or a flat profile: no shift can be read.
      if (changedPos.length === 0 || mx - mn <= 1e-9) return 0;
      const R = o.maxShiftPx ?? 0;
      // Mean residual per pixel over the changed positions for shift d, or Infinity when under half of them
      // have a source inside the band. `step` reads every step-th changed position (the coarse pass).
      const meanAt = (d, step) => {
        let sum = 0;
        let k = 0;
        let seen = 0;
        for (let j = 0; j < changedPos.length; j += step) {
          seen++;
          const x = changedPos[j];
          const s = x - d;
          if (s < 0 || s >= len) continue;
          sum += Math.abs(cur[off + x] - prv[off + s]);
          k++;
        }
        return k * 2 < seen ? Infinity : sum / (k * depth);
      };
      // Coarse to fine (speed only): every even shift on every fourth changed position, then the odd
      // neighbors of the best at full detail.
      let coarse = 0;
      let coarseMean = Infinity;
      for (let d = -R; d <= R; d += 2) {
        const m = meanAt(d, 4);
        if (m < coarseMean) {
          coarseMean = m;
          coarse = d;
        }
      }
      const mean0 = meanAt(0, 1);
      let best = 0;
      let bestMean = mean0;
      for (let d = Math.max(-R, coarse - 2); d <= Math.min(R, coarse + 2); d++) {
        const m = meanAt(d, 1);
        if (m < bestMean) {
          bestMean = m;
          best = d;
        }
      }
      if (best === 0 || bestMean >= o.flash.minLumaChange) return 0;
      // Periodic content cannot tell movement from inversion: an inverted stripe or checker pattern equals
      // itself moved by half its period either way. A shift whose mirror also explains the profile is not taken
      // (content of period P moving exactly P / 2 a frame then reads as a flash, a strobe-like case).
      if (meanAt(-best, 1) < o.flash.minLumaChange) return 0;
      return best;
    };
    // Whether the cell's change is the previous frame moved by (dx, dy): its mean luminance (and, near a red
    // state, u'v') within minLumaChange (and redChange) of the moved pixels. Pixels moved in from outside the
    // frame are left out; a cell with none left is read as moved.
    const movedBy = (c, D, P, dx, dy) => {
      const f = o.flash;
      const [x0, y0, x1, y1] = cellBounds(c);
      let lc = 0, lp = 0, rc = 0, gc = 0, bc = 0, rp = 0, gp = 0, bp = 0, k = 0;
      for (let y = y0; y < y1; y++) {
        const sy = y - dy;
        if (sy < 0 || sy >= fl.h) continue;
        for (let x = x0; x < x1; x++) {
          const sx = x - dx;
          if (sx < 0 || sx >= fl.w) continue;
          const i = (y * fl.w + x) * 4;
          const j = (sy * fl.w + sx) * 4;
          lc += LR[D[i]] + LG[D[i + 1]] + LB[D[i + 2]];
          lp += LR[P[j]] + LG[P[j + 1]] + LB[P[j + 2]];
          rc += D[i]; gc += D[i + 1]; bc += D[i + 2];
          rp += P[j]; gp += P[j + 1]; bp += P[j + 2];
          k++;
        }
      }
      if (k === 0) return true;
      if (Math.abs(lc - lp) / k >= f.minLumaChange) return false;
      const c1 = [Math.round(rc / k), Math.round(gc / k), Math.round(bc / k)];
      const c0 = [Math.round(rp / k), Math.round(gp / k), Math.round(bp / k)];
      if (redShare(...c1) >= f.redRatio || redShare(...c0) >= f.redRatio) {
        const a = uvOf(...c1);
        const b = uvOf(...c0);
        if (Math.hypot(a.u - b.u, a.v - b.v) > f.redChange) return false;
      }
      return true;
    };
    const readFlash = (img, t) => {
      const f = o.flash;
      if (fl === null || fl.w !== img.width || fl.h !== img.height) {
        fl = makeFlashCells(img.width, img.height);
        restart = true;
      }
      const { w, h, cols, rows, n, area, sumL, sumR, sumG, sumB } = fl;
      [fl.hprof, fl.hprev] = [fl.hprev, fl.hprof];
      [fl.vprof, fl.vprev] = [fl.vprev, fl.vprof];
      const { hprof, vprof } = fl;
      sumL.fill(0);
      sumR.fill(0);
      sumG.fill(0);
      sumB.fill(0);
      hprof.fill(0);
      vprof.fill(0);
      area.fill(0);
      const D = img.data;
      for (let y = 0, i = 0; y < h; y++) {
        const cy = (y / o.cellPx) | 0;
        const row = cy * cols;
        const hoff = cy * w;
        for (let cx = 0; cx < cols; cx++) {
          const end = Math.min((cx + 1) * o.cellPx, w);
          let l = 0, sr = 0, sg = 0, sb = 0;
          for (let x = cx * o.cellPx; x < end; x++, i += 4) {
            const r = D[i], g = D[i + 1], b = D[i + 2];
            const px = LR[r] + LG[g] + LB[b];
            l += px;
            hprof[hoff + x] += px;
            sr += r;
            sg += g;
            sb += b;
          }
          const c = row + cx;
          sumL[c] += l;
          sumR[c] += sr;
          sumG[c] += sg;
          sumB[c] += sb;
          area[c] += end - cx * o.cellPx;
          vprof[cx * h + y] += l;
        }
      }
      // Band shifts, only where cells changed beyond pixelNoise (hit has the same geometry when sizes agree).
      const cellHit = !restart && prev !== null && hit !== null && grid.width === w && grid.height === h ? hit : null;
      fl.hshift.fill(0);
      fl.vshift.fill(0);
      if (cellHit) {
        for (let r = 0; r < rows; r++) {
          let any = false;
          for (let cx = 0; cx < cols && !any; cx++) any = cellHit[r * cols + cx] === 1;
          if (any) fl.hshift[r] = bandShift(hprof, fl.hprev, r * w, w, Math.min(o.cellPx, h - r * o.cellPx));
        }
        for (let cx = 0; cx < cols; cx++) {
          let any = false;
          for (let r = 0; r < rows && !any; r++) any = cellHit[r * cols + cx] === 1;
          if (any) fl.vshift[cx] = bandShift(vprof, fl.vprev, cx * h, h, Math.min(o.cellPx, w - cx * o.cellPx));
        }
      }
      const fired = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
      const firedAny = [false, false, false, false];
      const closeW = [new Float64Array(n), new Float64Array(n)];
      const closeAny = [false, false];
      for (let c = 0; c < n; c++) {
        const L = sumL[c] / area[c];
        const r = Math.round(sumR[c] / area[c]);
        const g = Math.round(sumG[c] / area[c]);
        const b = Math.round(sumB[c] / area[c]);
        const share = redShare(r, g, b);
        const red = share >= f.redRatio;
        // u'v' only where a red state is involved, so the color cache stays small on a video.
        let uv = restart || red || fl.rred[c] ? uvOf(r, g, b) : NO_UV;
        let reset = restart;
        if (!reset && cellHit && cellHit[c]) {
          const cx = c % cols;
          const cy = (c - cx) / cols;
          const dx = fl.hshift[cy];
          const dy = fl.vshift[cx];
          if (dx !== 0 || dy !== 0) {
            fl.moved[c] = 1;
            if ((dx !== 0 && movedBy(c, D, prev.data, dx, 0)) || (dy !== 0 && movedBy(c, D, prev.data, 0, dy))) {
              reset = true;
              uv = uvOf(r, g, b);
            }
          }
        }
        if (reset) {
          fl.ext[c] = fl.lo[c] = fl.hi[c] = L;
          fl.sign[c] = 0;
          fl.open[c] = 0;
          fl.ru[c] = uv.u;
          fl.rv[c] = uv.v;
          fl.rred[c] = red ? 1 : 0;
          fl.rshare[c] = share;
          fl.rsign[c] = 0;
          fl.ropen[c] = 0;
          if (restart) fl.moved[c] = 0;
          snapshot(c, D);
          continue;
        }
        // General: follow the current peak or valley; a swing back of minLumaChange is a transition.
        let fire = 0;
        let follow = false;
        const s = fl.sign[c];
        if (s === 0) {
          if (L > fl.hi[c]) fl.hi[c] = L;
          if (L < fl.lo[c]) fl.lo[c] = L;
          if (L - fl.lo[c] >= f.minLumaChange && fl.lo[c] < f.maxDarkLuma) fire = 1;
          else if (fl.hi[c] - L >= f.minLumaChange && L < f.maxDarkLuma) fire = -1;
        } else if (s === 1) {
          if (L > fl.ext[c]) {
            fl.ext[c] = L;
            follow = true;
          } else if (fl.ext[c] - L >= f.minLumaChange && L < f.maxDarkLuma) fire = -1;
        } else {
          if (L < fl.ext[c]) {
            fl.ext[c] = L;
            follow = true;
          } else if (L - fl.ext[c] >= f.minLumaChange && fl.ext[c] < f.maxDarkLuma) fire = 1;
        }
        // Red: a change to or from a saturated red state of more than redChange in u'v'.
        let rs = 0;
        if ((fl.rred[c] || red) && Math.hypot(uv.u - fl.ru[c], uv.v - fl.rv[c]) > f.redChange) {
          rs = red && !fl.rred[c] ? 1 : fl.rred[c] && !red ? -1 : share >= fl.rshare[c] ? 1 : -1;
        }
        const weight = fire !== 0 || rs !== 0 ? changedSinceAndSnap(c, D) : 0;
        if (fire !== 0) {
          fl.sign[c] = fire;
          fl.ext[c] = L;
          fired[fire === 1 ? 0 : 1][c] = weight;
          firedAny[fire === 1 ? 0 : 1] = true;
          if (fl.open[c]) {
            closeW[0][c] = weight;
            closeAny[0] = true;
            fl.open[c] = 0;
          } else {
            fl.open[c] = 1;
          }
        }
        if (rs !== 0) {
          fl.ru[c] = uv.u;
          fl.rv[c] = uv.v;
          fl.rred[c] = red ? 1 : 0;
          fl.rshare[c] = share;
          fired[rs === 1 ? 2 : 3][c] = weight;
          firedAny[rs === 1 ? 2 : 3] = true;
          if (rs !== fl.rsign[c]) {
            if (fl.ropen[c] !== 0 && fl.ropen[c] !== rs) {
              closeW[1][c] = weight;
              closeAny[1] = true;
              fl.ropen[c] = 0;
            } else {
              fl.ropen[c] = rs;
            }
          }
          fl.rsign[c] = rs;
        }
        if (fire === 0 && rs === 0 && follow) snapshot(c, D);
      }
      restart = false;
      // Events: the cells that made a transition of one kind and sign in this frame cover more than the share.
      for (let k = 0; k < 4; k++) {
        if (firedAny[k] && windowMax(fired[k], cols, rows, fl.wc, fl.hc) > fl.needed) {
          events.push({ t, sign: k % 2 === 0 ? 1 : -1, red: k >= 2 });
        }
      }
      // A flash of the field closes in this frame when the cells closing one cover more than the share.
      for (let k = 0; k < 2; k++) {
        if (!closeAny[k] || windowMax(closeW[k], cols, rows, fl.wc, fl.hc) <= fl.needed) continue;
        let moved = false;
        let c0 = Infinity, c1 = -1, r0 = Infinity, r1 = -1;
        for (let c = 0; c < n; c++) {
          if (closeW[k][c] === 0) continue;
          const cx = c % cols;
          const cy = (c - cx) / cols;
          c0 = Math.min(c0, cx);
          c1 = Math.max(c1, cx);
          r0 = Math.min(r0, cy);
          r1 = Math.max(r1, cy);
          if (fl.moved[c]) moved = true;
        }
        const x0 = c0 * o.cellPx;
        const y0 = r0 * o.cellPx;
        const x1 = Math.min((c1 + 1) * o.cellPx, w);
        const y1 = Math.min((r1 + 1) * o.cellPx, h);
        // The closing cells (index, weight, moved), kept for the in-place reading of result().
        const cells = [];
        for (let c = 0; c < n; c++) if (closeW[k][c] > 0) cells.push(c, closeW[k][c], fl.moved[c]);
        closingCells.push({ cols, rows, wc: fl.wc, hc: fl.hc, needed: fl.needed, w, h, cells });
        closings.push({
          t,
          red: k === 1,
          moved,
          box: { x: Math.round(x0 / o.scale), y: Math.round(y0 / o.scale), width: Math.round((x1 - x0) / o.scale), height: Math.round((y1 - y0) / o.scale) },
        });
      }
      for (let c = 0; c < n; c++) if (closeW[0][c] > 0 || closeW[1][c] > 0) fl.moved[c] = 0;
    };
    // The most of the given closing times in any half-open span [s, s + 1000), and the start s of the first.
    const perSecond = (times) => {
      let best = 0;
      let at = null;
      for (let i = 0, j = 0; i < times.length; i++) {
        while (j < times.length && times[j] < times[i] + 1000) j++;
        if (j - i > best) {
          best = j - i;
          at = times[i];
        }
      }
      return { best, at };
    };
    const topOf = (list) => {
      const general = perSecond(list.filter((x) => !x.red).map((x) => x.t));
      const red = perSecond(list.filter((x) => x.red).map((x) => x.t));
      const top = red.best > general.best ? red : general;
      return { maxPerSecond: top.best, at: top.at };
    };

    // Whether a closing is a flash in place (per closing box): its cells that moved
    // (a shift found since their last flash) or that meet a box of movers (CSS px: elements the caller knows
    // move) are left out, and what is left must still cover more than the share of some field.
    const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const inPlaceOf = (k, movers) => {
      const g = closingCells[k];
      const mask = new Float64Array(g.cols * g.rows);
      for (let j = 0; j < g.cells.length; j += 3) {
        const c = g.cells[j];
        if (g.cells[j + 2]) continue;
        const cx = c % g.cols;
        const cy = (c - cx) / g.cols;
        const x0 = cx * o.cellPx;
        const y0 = cy * o.cellPx;
        const cell = { x: x0 / o.scale, y: y0 / o.scale, width: (Math.min(x0 + o.cellPx, g.w) - x0) / o.scale, height: (Math.min(y0 + o.cellPx, g.h) - y0) / o.scale };
        if (movers.some((m) => meets(cell, m))) continue;
        mask[c] = g.cells[j + 1];
      }
      return windowMax(mask, g.cols, g.rows, g.wc, g.hc) > g.needed;
    };

    // opts.movers: boxes in CSS px of content the caller knows moves (elements whose animation changes a
    // move property); flashes.inPlace counts only closings that are flashes without them.
    // opts.settleIgnore: boxes in CSS px of areas that keep moving (moving content, endless animations);
    // settle leaves out the changed cells that meet them, and settle.ignoredAreas counts the boxes that met
    // any cell changed after load.
    const result = (opts = {}) => {
      const movers = opts.movers ?? [];
      const ignore = opts.settleIgnore ?? [];
      const moving = [];
      let settle = null;
      if (grid !== null) {
        const n = grid.cols * grid.rows;
        const moves = new Uint8Array(n);
        const used = new Uint8Array(ignore.length);
        let lastChange = null;
        let leftOut = 0;
        for (let c = 0; c < n; c++) {
          if (Number.isNaN(grid.first[c])) continue;
          const isMoving = grid.seconds[c].size >= o.minMovingSeconds && grid.last[c] - grid.first[c] > o.maxMovingMs;
          if (isMoving) moves[c] = 1;
          if (grid.last[c] < o.loadMs) continue;
          // A cell changed after load that is moving content, or that meets an area given as one that keeps
          // moving, is left out of settle and counts toward settle.ignoredAreas.
          let skip = isMoving;
          if (ignore.length > 0) {
            const cx = c % grid.cols;
            const cy = (c - cx) / grid.cols;
            const x0 = cx * o.cellPx;
            const y0 = cy * o.cellPx;
            const cell = { x: x0 / o.scale, y: y0 / o.scale, width: (Math.min(x0 + o.cellPx, grid.width) - x0) / o.scale, height: (Math.min(y0 + o.cellPx, grid.height) - y0) / o.scale };
            ignore.forEach((b, k) => {
              if (meets(cell, b)) {
                used[k] = 1;
                skip = true;
              }
            });
          }
          if (skip) {
            leftOut++;
            continue;
          }
          if (lastChange === null || grid.last[c] > lastChange) lastChange = grid.last[c];
        }
        const ignoredAreas = used.reduce((s, u) => s + u, 0);
        // Every cell changed after load was left out as an area that keeps moving: nothing was compared.
        settle = lastChange === null
          ? { lastChangeMs: 0, unsettled: false, ignoredAreas, ...(leftOut > 0 ? { allLeftOut: true } : {}) }
          : { lastChangeMs: lastChange - o.loadMs, unsettled: lastChange > lastT - o.quietMs, ignoredAreas };
        // Touching moving cells (edges or corners) merge into one box.
        const seen = new Uint8Array(n);
        for (let c = 0; c < n; c++) {
          if (!moves[c] || seen[c]) continue;
          const stack = [c];
          seen[c] = 1;
          let c0 = Infinity, c1 = -1, r0 = Infinity, r1 = -1, firstMs = Infinity, lastMs = -Infinity;
          const seconds = new Set();
          while (stack.length) {
            const k = stack.pop();
            const cx = k % grid.cols;
            const cy = (k - cx) / grid.cols;
            c0 = Math.min(c0, cx);
            c1 = Math.max(c1, cx);
            r0 = Math.min(r0, cy);
            r1 = Math.max(r1, cy);
            firstMs = Math.min(firstMs, grid.first[k]);
            lastMs = Math.max(lastMs, grid.last[k]);
            for (const s of grid.seconds[k]) seconds.add(s);
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= grid.cols || ny >= grid.rows) continue;
                const m = ny * grid.cols + nx;
                if (moves[m] && !seen[m]) {
                  seen[m] = 1;
                  stack.push(m);
                }
              }
            }
          }
          const x0 = c0 * o.cellPx;
          const y0 = r0 * o.cellPx;
          const x1 = Math.min((c1 + 1) * o.cellPx, grid.width);
          const y1 = Math.min((r1 + 1) * o.cellPx, grid.height);
          moving.push({
            box: { x: Math.round(x0 / o.scale), y: Math.round(y0 / o.scale), width: Math.round((x1 - x0) / o.scale), height: Math.round((y1 - y0) / o.scale) },
            firstMs,
            lastMs,
            seconds: seconds.size,
          });
        }
        moving.sort((p, q) => p.firstMs - q.firstMs || p.box.y - q.box.y || p.box.x - q.box.x);
      }
      let flashes = null;
      if (o.flash) {
        const all = closings.map((x, k) => ({ ...x, box: { ...x.box }, inPlace: inPlaceOf(k, movers) }));
        flashes = {
          events: events.map((e) => ({ ...e })),
          ...topOf(all),
          inPlace: topOf(all.filter((x) => x.inPlace)),
          closings: all,
        };
      }
      const notes = skipped > 0 ? ["Flashes are not read while the page scrolls."] : [];
      return {
        count,
        changeIntervalMs: median(intervals),
        changedAt: [...changedAt],
        settle,
        moving,
        flashes,
        film: film.filter((f) => f.frame !== null).map((f) => ({ offset: f.offset, t: f.t, frame: f.frame })),
        notes,
      };
    };

    return { push, result };
  };

  // Bands of one gradient shot. On the rows and the columns at 25, 50 and 75 percent, runs of identical color;
  // an interior run is a band when both neighbors differ from it by at most bandLevels in every channel. Per
  // line: the widest band, the steps (runs) of the gradient that holds it (neighbors at most bandLevels apart)
  // and levelStep, the largest channel difference between neighbor runs there. The element reading is the
  // median line by widest band (the upper one of an even count) with its axis; null when no line has a band.
  const bandsOf = (img, { bandLevels }) => {
    const { width: w, height: h, data } = img;
    const near = (a, b) => Math.abs(a[0] - b[0]) <= bandLevels && Math.abs(a[1] - b[1]) <= bandLevels && Math.abs(a[2] - b[2]) <= bandLevels;
    const gap = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
    const readLine = (axis, n, at) => {
      const runs = [];
      for (let k = 0; k < n; k++) {
        const i = (axis === "row" ? at * w + k : k * w + at) * 4;
        const c = [data[i], data[i + 1], data[i + 2]];
        const last = runs[runs.length - 1];
        if (last && last.c[0] === c[0] && last.c[1] === c[1] && last.c[2] === c[2]) last.len++;
        else runs.push({ c, len: 1 });
      }
      let widest = -1;
      for (let k = 1; k < runs.length - 1; k++) {
        if (near(runs[k - 1].c, runs[k].c) && near(runs[k].c, runs[k + 1].c) && (widest < 0 || runs[k].len > runs[widest].len)) widest = k;
      }
      if (widest < 0) return null;
      let a = widest;
      let b = widest;
      while (a > 0 && near(runs[a - 1].c, runs[a].c)) a--;
      while (b < runs.length - 1 && near(runs[b].c, runs[b + 1].c)) b++;
      let levelStep = 0;
      for (let k = a; k < b; k++) levelStep = Math.max(levelStep, gap(runs[k].c, runs[k + 1].c));
      return { axis, steps: b - a + 1, widestBandPx: runs[widest].len, levelStep };
    };
    const lines = [];
    for (const [axis, n, size] of [["row", w, h], ["column", h, w]]) {
      const at = [...new Set([0.25, 0.5, 0.75].map((p) => Math.min(size - 1, Math.floor(size * p))))];
      for (const k of at) {
        const r = readLine(axis, n, k);
        if (r) lines.push(r);
      }
    }
    if (lines.length === 0) return null;
    const sorted = lines.map((r, i) => ({ r, i })).sort((p, q) => p.r.widestBandPx - q.r.widestBandPx || p.i - q.i);
    return { ...sorted[sorted.length >> 1].r };
  };

  return { createAnalyzer, bandsOf };
}

// Evaluated as one expression: an IIFE that returns the color library of the chart measure,
// { VIEWS, SEVERITY, MAX_SERIES, toLab, deltaE, simulate, saturated, simulateImage, bucketsOf }, over { r, g, b }
// in 0 to 255 and { width, height, data } images (RGBA bytes). Interpolated as an argument value into the
// analysis page and loaded in Node with vm.runInNewContext (src/measure/cvd.mjs), so the sheet and the
// distances come from one model. Plain script, no imports, no trailing semicolon.
//
// Color vision deficiency: Machado, Oliveira and Fernandes (2009), "A Physiologically-based Model for
// Simulation of Color Vision Deficiency", IEEE TVCG 15(6). Matrices copied from Table 1 of the authors' page,
// https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html (opened 2026-11-26), at
// severity 1.0, which the page calls "the highest severity or a case of dichromacy": its Protanomaly,
// Deuteranomaly and Tritanomaly columns at 1.0, named here protanopia, deuteranopia and tritanopia. The page
// names no color space (it multiplies "the reference RGB color"); the matrices are applied in
// linear sRGB, (our claim). The result is clamped to 0 to 1 in linear, then encoded and rounded to 0 to 255.
//
// Conversions: CSS Color 4 (W3C Candidate Recommendation Draft, 23 November 2026), section 19
// "Sample code for Color Conversions", https://www.w3.org/TR/css-color-4/#color-conversion-code
// (opened 2026-11-26): the sRGB transfer functions (0.04045), linear sRGB to XYZ D65, Bradford D65 to D50, the D50 white and XYZ to Lab.
// Delta E is CIE 1976 (Euclidean distance in Lab). Grayscale uses, on purpose, the WCAG 2 relative luminance
// of src/measure/in-page/contrast.js (0.03928), inlined, so the gray matches the contrast checks.
//
// `saturated` copies `hsl` of src/measure/in-page/color.js (rounded HSL in percent) and the predicate of
// src/report/evaluators/color.mjs (PA4, color H2: saturation above minSaturation, lightness from minLightness
// to maxLightness); those two files are the source of truth (tested in tests/cvd.test.mjs).
// `bucketsOf` quantizes as the color measurer does (4 bits per channel, mean real color per bucket).
(() => {
  const VIEWS = ["normal", "protanopia", "deuteranopia", "tritanopia", "grayscale"];
  // The full deficiency, the strongest case of the model (a definition).
  const SEVERITY = 1;
  // Equals MAX_SERIES of src/measure/chart-read.mjs (sampling limit; a test checks they are equal).
  const MAX_SERIES = 20;
  const MATRICES = {
    protanopia: [
      [0.152286, 1.052583, -0.204868],
      [0.114503, 0.786281, 0.099216],
      [-0.003882, -0.048116, 1.051998],
    ],
    deuteranopia: [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.01182, 0.04294, 0.968881],
    ],
    tritanopia: [
      [1.255528, -0.076749, -0.178779],
      [-0.078411, 0.930809, 0.147602],
      [0.004733, 0.691367, 0.3039],
    ],
  };

  const multiply = (M, v) => M.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);

  // CSS Color 4 lin_sRGB and gam_sRGB.
  const linear = (val) => {
    const sign = val < 0 ? -1 : 1;
    const abs = Math.abs(val);
    if (abs <= 0.04045) return val / 12.92;
    return sign * Math.pow((abs + 0.055) / 1.055, 2.4);
  };
  const gamma = (val) => {
    const sign = val < 0 ? -1 : 1;
    const abs = Math.abs(val);
    if (abs > 0.0031308) return sign * (1.055 * Math.pow(abs, 1 / 2.4) - 0.055);
    return 12.92 * val;
  };
  const toLinear = ({ r, g, b }) => [r, g, b].map((v) => linear(v / 255));
  const byte = (v) => Math.min(255, Math.max(0, Math.round(v)));
  const fromLinear = (rgb) => {
    const [r, g, b] = rgb.map((v) => byte(255 * gamma(Math.min(1, Math.max(0, v)))));
    return { r, g, b };
  };

  // CSS Color 4 lin_sRGB_to_XYZ, D65_to_D50, D50 and XYZ_to_Lab.
  const SRGB_TO_XYZ = [
    [506752 / 1228815, 87881 / 245763, 12673 / 70218],
    [87098 / 409605, 175762 / 245763, 12673 / 175545],
    [7918 / 409605, 87881 / 737289, 1001167 / 1053270],
  ];
  const D65_TO_D50 = [
    [1.0479297925449969, 0.022946870601609652, -0.05019226628920524],
    [0.02962780877005599, 0.9904344267538799, -0.017073799063418826],
    [-0.009243040646204504, 0.015055191490298152, 0.7518742814281371],
  ];
  const D50 = [0.3457 / 0.3585, 1.0, (1.0 - 0.3457 - 0.3585) / 0.3585];
  const EPSILON = 216 / 24389;
  const KAPPA = 24389 / 27;
  const toLab = (rgb) => {
    const xyz = multiply(D65_TO_D50, multiply(SRGB_TO_XYZ, toLinear(rgb))).map((v, i) => v / D50[i]);
    const f = xyz.map((v) => (v > EPSILON ? Math.cbrt(v) : (KAPPA * v + 16) / 116));
    return { L: 116 * f[1] - 16, a: 500 * (f[0] - f[1]), b: 200 * (f[1] - f[2]) };
  };
  const deltaE = (x, y) => {
    const p = toLab(x), q = toLab(y);
    return Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b);
  };

  // WCAG 2 relative luminance (src/measure/in-page/contrast.js) and the sRGB gray that has it.
  const wcagLin = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lum = ({ r, g, b }) => 0.2126 * wcagLin(r) + 0.7152 * wcagLin(g) + 0.0722 * wcagLin(b);
  const grayOf = (y) => {
    const v = byte(255 * (y <= 0.03928 / 12.92 ? y * 12.92 : 1.055 * Math.pow(y, 1 / 2.4) - 0.055));
    return { r: v, g: v, b: v };
  };

  const simulate = (rgb, view) => {
    if (view === "normal") return { r: byte(rgb.r), g: byte(rgb.g), b: byte(rgb.b) };
    if (view === "grayscale") return grayOf(lum(rgb));
    const M = MATRICES[view];
    if (!M) throw new Error(`unknown view: ${view}`);
    return fromLinear(multiply(M, toLinear(rgb)));
  };

  // Copy of `hsl` in src/measure/in-page/color.js (source of truth).
  const hsl = ({ r, g, b }) => {
    const [R, G, B] = [r, g, b].map((v) => v / 255);
    const M = Math.max(R, G, B), m = Math.min(R, G, B), l = (M + m) / 2;
    let h = 0, s = 0;
    if (M !== m) {
      const d = M - m;
      s = l > 0.5 ? d / (2 - M - m) : d / (M + m);
      h = M === R ? (G - B) / d + (G < B ? 6 : 0) : M === G ? (B - R) / d + 2 : (R - G) / d + 4;
      h *= 60;
    }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  };
  const saturated = (rgb, { minSaturation, minLightness, maxLightness }) => {
    const { s, l } = hsl(rgb);
    return s > minSaturation && l >= minLightness && l <= maxLightness;
  };

  const simulateImage = (img, view) => {
    const src = img.data;
    const data = new Uint8ClampedArray(src.length);
    const cache = new Map();
    for (let i = 0; i < src.length; i += 4) {
      const key = (src[i] << 16) | (src[i + 1] << 8) | src[i + 2];
      let c = cache.get(key);
      if (!c) cache.set(key, (c = simulate({ r: src[i], g: src[i + 1], b: src[i + 2] }, view)));
      data[i] = c.r;
      data[i + 1] = c.g;
      data[i + 2] = c.b;
      data[i + 3] = src[i + 3];
    }
    return { width: img.width, height: img.height, data };
  };

  const hex = ({ r, g, b }) => "#" + [r, g, b].map((v) => byte(v).toString(16).padStart(2, "0")).join("");
  const bucketsOf = (img, { minShare }) => {
    const px = img.data;
    const buckets = new Map();
    let total = 0;
    for (let i = 0; i < px.length; i += 4) {
      const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { key, n: 0, r: 0, g: 0, b: 0 }));
      b.n++;
      b.r += px[i];
      b.g += px[i + 1];
      b.b += px[i + 2];
      total++;
    }
    if (total === 0) return [];
    const sorted = [...buckets.values()].sort((x, y) => y.n - x.n || x.key - y.key);
    return sorted
      .slice(1)
      .filter((b) => b.n / total >= minShare)
      .slice(0, MAX_SERIES)
      .map((b) => ({ hex: hex({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n }), share: b.n / total }));
  };

  return { VIEWS, SEVERITY, MAX_SERIES, toLab, deltaE, simulate, saturated, simulateImage, bucketsOf };
})()

// Evaluated inside the page as a function expression: (input, contrast) => result, where contrast is the value
// of in-page/contrast.js ({ lin, lum, ratio }). Plain script, no imports, nothing fetched.
// input = { tiles: { size, file, url }[] (PNG data URLs, each size by size px, transparent around the symbol),
//           ref (the largest size of the main file), main (its file label), fileRefs { [file]: largest size },
//           backgrounds { name, hex }[], maxParts }.
// Returns { silhouette: { size, overlap }[] | null, empty, opaque, parts, colors, contrast }.
async (input, contrast) => {
  // Definition: a pixel belongs to the symbol when its alpha is at least half of 255.
  const SYMBOL_ALPHA = 128;
  const { ratio } = contrast;

  const decode = async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    return { w: canvas.width, h: canvas.height, px: g.getImageData(0, 0, canvas.width, canvas.height).data };
  };
  const tiles = [];
  for (const t of input.tiles) tiles.push({ ...t, ...(await decode(t.url)) });
  const at = (file, size) => tiles.find((t) => t.file === file && t.size === size);
  const isSymbol = (t, x, y) => t.px[(y * t.w + x) * 4 + 3] >= SYMBOL_ALPHA;
  const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const keyOf = (px, i) => ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);

  // ---- silhouette: overlap of the symbol pixels at ref and at each size mapped onto the ref grid ----
  const big = at(input.main, input.ref);
  let opaque = true;
  let inA = 0;
  for (let i = 3; i < big.px.length; i += 4) {
    if (big.px[i] < SYMBOL_ALPHA) opaque = false;
    else inA += 1;
  }
  const empty = inA === 0;
  let silhouette = null;
  if (!opaque && !empty) {
    silhouette = [];
    const R = input.ref;
    for (const t of tiles) {
      let both = 0;
      let either = 0;
      for (let y = 0; y < R; y++) {
        const ys = Math.floor((y * t.size) / R);
        for (let x = 0; x < R; x++) {
          const a = isSymbol(big, x, y);
          const b = isSymbol(t, Math.floor((x * t.size) / R), ys);
          if (a && b) both += 1;
          if (a || b) either += 1;
        }
      }
      silhouette.push({ size: t.size, overlap: +(both / either).toFixed(3) });
    }
  }

  // ---- parts: color buckets of each file's own ref render, kept at a size when one symbol pixel falls in it ----
  const parts = [];
  const colors = {};
  for (const [file, fref] of Object.entries(input.fileRefs)) {
    const t = at(file, fref);
    const buckets = new Map();
    let total = 0;
    for (let i = 0; i < t.px.length; i += 4) {
      if (t.px[i + 3] < SYMBOL_ALPHA) continue;
      const key = keyOf(t.px, i);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { key, n: 0, r: 0, g: 0, b: 0 }));
      b.n += 1;
      b.r += t.px[i];
      b.g += t.px[i + 1];
      b.b += t.px[i + 2];
      total += 1;
    }
    colors[file] = buckets.size;
    const kept = [...buckets.values()].sort((p, q) => q.n - p.n || p.key - q.key).slice(0, input.maxParts);
    const own = tiles.filter((x) => x.file === file);
    const present = own.map((x) => {
      const keys = new Set();
      for (let i = 0; i < x.px.length; i += 4) if (x.px[i + 3] >= SYMBOL_ALPHA) keys.add(keyOf(x.px, i));
      return { size: x.size, keys };
    });
    for (const b of kept) {
      parts.push({
        file,
        hex: hex(b.r / b.n, b.g / b.n, b.b / b.n),
        share: +(b.n / total).toFixed(3),
        keptAt: present.filter((p) => p.keys.has(b.key)).map((p) => p.size),
        lostAt: present.filter((p) => !p.keys.has(b.key)).map((p) => p.size),
      });
    }
  }

  // ---- edge contrast: each edge pixel composited over the background, its ratio to the background ----
  const rgb = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
  const out = [];
  for (const t of tiles) {
    const edge = [];
    for (let y = 0; y < t.h; y++) {
      for (let x = 0; x < t.w; x++) {
        if (!isSymbol(t, x, y)) continue;
        const outside = (nx, ny) => nx < 0 || ny < 0 || nx >= t.w || ny >= t.h || !isSymbol(t, nx, ny);
        if (outside(x - 1, y) || outside(x + 1, y) || outside(x, y - 1) || outside(x, y + 1)) edge.push((y * t.w + x) * 4);
      }
    }
    for (const bg of input.backgrounds) {
      const b = rgb(bg.hex);
      const ratios = edge
        .map((i) => {
          const a = t.px[i + 3] / 255;
          const c = { r: a * t.px[i] + (1 - a) * b.r, g: a * t.px[i + 1] + (1 - a) * b.g, b: a * t.px[i + 2] + (1 - a) * b.b };
          return ratio(c, b);
        })
        .sort((p, q) => p - q);
      const n = ratios.length;
      const median = n === 0 ? null : +(n % 2 ? ratios[(n - 1) / 2] : (ratios[n / 2 - 1] + ratios[n / 2]) / 2).toFixed(2);
      out.push({ size: t.size, background: bg.name, hex: bg.hex, median, edgePixels: n });
    }
  }
  return { silhouette, empty, opaque, parts, colors, contrast: out };
}

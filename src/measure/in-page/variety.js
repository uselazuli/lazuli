// Evaluated inside the page by src/measure/variety.mjs. Plain script, no imports. It evaluates to a function of
// opts = { n: { <marker id>: { <number>: value } }, d: { <marker id>: { <definition>: value | { value, flags } } },
// frozen: { <number or definition>: value }, maxElements } and returns what the page shows: the section sequence,
// the element pairs, the hero layout, the first families of the display and text roles, the frozen-look facts,
// the markers read here (id and where) and, for the glow marker, the raw colors the caller judges in Lab (ground
// and glows). Every number, pattern and measuring resolution comes from rules/ui/variety-markers.yaml.
(opts) => {
  const vw = innerWidth;
  const vh = innerHeight;
  const N = opts.n;
  const D = opts.d;
  const all = [...document.body.querySelectorAll("*")].filter((el) => !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "META", "LINK"].includes(el.tagName));
  const capped = all.length > opts.maxElements;
  const els = all.slice(0, opts.maxElements);

  const cs = (el, pseudo) => getComputedStyle(el, pseudo ?? null);
  const rectOf = (el) => el.getBoundingClientRect();
  const shown = (el) => {
    const r = rectOf(el);
    const s = cs(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const selectorOf = (el) => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return `${tag}#${el.id}`;
    const cls = [...el.classList].slice(0, 2).join(".");
    return cls ? `${tag}.${cls}` : tag;
  };
  const parts = (el) => {
    const out = [{ s: cs(el), pseudo: null }];
    for (const pseudo of ["::before", "::after"]) {
      const s = cs(el, pseudo);
      if (s.content !== "none" && s.content !== "normal") out.push({ s, pseudo });
    }
    return out;
  };
  const maskOf = (s) => {
    const m = s.getPropertyValue("mask-image") || s.getPropertyValue("-webkit-mask-image") || "none";
    return m.trim();
  };
  const hasGradient = (v) => /gradient\(/.test(v || "");

  // A CSS color to [r, g, b, a] through a 1 px canvas, so any syntax the browser knows is read the same way.
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const g2 = canvas.getContext("2d", { willReadFrequently: true });
  const rgba = (text) => {
    g2.clearRect(0, 0, 1, 1);
    g2.fillStyle = "rgba(0, 0, 0, 0)";
    g2.fillStyle = text;
    g2.fillRect(0, 0, 1, 1);
    const d = g2.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], Math.round((d[3] / 255) * 1000) / 1000];
  };
  const COLOR = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}\b|\btransparent\b/gi;
  const colorsIn = (text) => (String(text).match(COLOR) ?? []).map(rgba);
  const alphaOf = (text) => rgba(text)[3];

  // Infinite animations, by target element and pseudo element.
  const loops = [];
  for (const a of document.getAnimations()) {
    const effect = a.effect;
    if (!effect?.target || effect.getComputedTiming().iterations !== Infinity) continue;
    loops.push({ el: effect.target, pseudo: effect.pseudoElement ?? null, name: a.animationName || "script" });
  }

  const markers = [];
  const mark = (id, at) => markers.push({ id, at });

  // ---- sequence, pairs, hero ----
  const pieces = [...document.querySelectorAll("[data-piece]")].filter(shown);
  pieces.sort((a, b) => rectOf(a).top - rectOf(b).top);
  const layoutOf = (el) => el.getAttribute("data-layout") || "default";
  const sequence = pieces.map((el) => `${el.getAttribute("data-piece")}:${layoutOf(el)}`);
  const heroEl = [...document.querySelectorAll('[data-piece="hero"]')].find(shown) ?? null;
  const hero = heroEl ? layoutOf(heroEl) : null;
  const elements = [...new Set([...document.querySelectorAll("[data-element]")].map((el) => {
    const form = el.getAttribute("data-form");
    return form ? `${el.getAttribute("data-element")}:${form}` : el.getAttribute("data-element");
  }))].sort();

  // ---- fonts: the first family of the first heading and of the longest paragraph ----
  const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "math", "emoji", "fangsong", "-apple-system", "blinkmacsystemfont"]);
  const firstFamily = (el) => {
    const m = /^\s*(?:"([^"]*)"|'([^']*)'|([^,]+))/.exec(cs(el).fontFamily || "");
    const name = (m ? m[1] ?? m[2] ?? m[3] : "").trim();
    return name ? { declared: name, named: !GENERIC.has(name.toLowerCase()) } : null;
  };
  const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(shown);
  const h1 = headings.find((h) => h.tagName === "H1") ?? null;
  const firstHeading = h1 ?? headings[0] ?? null;
  const texts = [...document.querySelectorAll("p, li, dd, blockquote, td")].filter(shown);
  texts.sort((a, b) => b.textContent.trim().length - a.textContent.trim().length);
  const textEl = texts[0] ?? document.body;
  const fonts = { display: firstHeading ? firstFamily(firstHeading) : null, text: firstFamily(textEl) };

  // ---- violet-glow: raw colors, judged by the caller ----
  const bgOf = (el) => rgba(cs(el).backgroundColor);
  // The first background color that is not transparent on el or an ancestor, else white.
  const effectiveBg = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const c = bgOf(e);
      if (c[3] > 0) return c;
    }
    return [255, 255, 255, 1];
  };
  // The ground behind the first heading (a dark wrapper counts, not only body or html).
  const ground = effectiveBg(firstHeading ?? document.body);
  const glows = [];
  if (firstHeading) {
    const hr = rectOf(firstHeading);
    for (const el of [document.documentElement, ...els]) {
      if (firstHeading.contains(el) && el !== firstHeading) continue;
      if (!meets(rectOf(el), hr)) continue;
      for (const { s, pseudo } of parts(el)) {
        const colors = [];
        if (/radial-gradient\(/.test(s.backgroundImage)) colors.push(...colorsIn(s.backgroundImage));
        if (/blur\(/.test(s.filter)) colors.push(rgba(s.backgroundColor));
        if (colors.length) glows.push({ selector: selectorOf(el) + (pseudo ?? ""), colors });
      }
    }
  }

  // ---- masked-dots ----
  {
    const n = N["masked-dots"];
    const view = { left: 0, top: 0, right: vw, bottom: vh };
    for (const el of els) {
      const r = rectOf(el);
      const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
      const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      if (!meets(r, view) || (w * h) / (vw * vh) < n.minCover) continue;
      const own = maskOf(cs(el)) !== "none";
      const hit = parts(el).find(({ s }) => {
        if (s.backgroundImage === "none" || s.backgroundRepeat.split(",").every((x) => x.trim() === "no-repeat")) return false;
        const sizes = (s.backgroundSize.match(/[\d.]+px/g) ?? []).map(parseFloat);
        if (sizes.length === 0 || sizes.some((v) => v > n.maxTilePx)) return false;
        return own || maskOf(s) !== "none";
      });
      if (hit) {
        mark("masked-dots", selectorOf(el) + (hit.pseudo ?? ""));
        break;
      }
    }
  }

  // ---- pill-hero ----
  if (h1 && shown(h1)) {
    const n = N["pill-hero"];
    const edge = D["pill-hero"].edgePx;
    const range = document.createRange();
    range.selectNodeContents(h1);
    const tr = range.getBoundingClientRect();
    const hr = rectOf(h1);
    const centered = Math.abs((tr.left + tr.right) / 2 - vw / 2) <= n.maxCenterOffset * vw;
    const box = h1.closest("section, header, [data-piece]") ?? h1.parentElement;
    const drawn = (s) => rgba(s.backgroundColor)[3] > 0 || ["Top", "Right", "Bottom", "Left"].every((k) => parseFloat(s[`border${k}Width`]) > 0);
    const before = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const badge = [...box.querySelectorAll("*")].find((el) => {
      if (!before(el, h1) || el.contains(h1) || !shown(el) || !el.textContent.trim()) return false;
      const r = rectOf(el);
      const s = cs(el);
      const radius = parseFloat(s.borderTopLeftRadius) * (s.borderTopLeftRadius.endsWith("%") ? r.width / 100 : 1);
      return drawn(s) && r.height <= n.maxBadgeHeightPx && radius >= r.height / 2 - edge && r.bottom <= hr.top + edge && hr.top - r.bottom <= n.maxBadgeGapPx;
    });
    const buttonish = (el) => {
      if (el.matches("button, input[type=submit], input[type=button], [role=button]")) return true;
      return el.tagName === "A" && drawn(cs(el));
    };
    const buttons = [...box.querySelectorAll("a, button, input, [role=button]")].filter(
      (el) => before(h1, el) && shown(el) && buttonish(el) && rectOf(el).top < vh && !el.parentElement.closest("a, button, [role=button]"),
    );
    if (centered && badge && buttons.length === 2) mark("pill-hero", `${selectorOf(badge)} above ${selectorOf(h1)}, then ${buttons.map(selectorOf).join(" and ")}`);
  }

  // ---- tilted-product ----
  {
    const n = N["tilted-product"];
    const tiltOf = (el) => {
      for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
        const s = cs(e);
        // The rotate property: "x 20deg", "y 20deg" or a vector "0 1 0 20deg" turn out of the screen plane.
        const rot = /^(?:(x|y)|(-?[\d.e]+)\s+(-?[\d.e]+)\s+-?[\d.e]+)\s+(-?[\d.e]+)deg$/.exec((s.rotate || "none").trim());
        if (rot && (rot[1] || Math.hypot(Number(rot[2]), Number(rot[3])) > 0) && Math.abs(Number(rot[4])) >= n.minTiltDeg) return e;
        const m = /^matrix3d\(([^)]*)\)/.exec(s.transform || "");
        if (!m) continue;
        const v = m[1].split(",").map(Number);
        if (v[11] !== 0) return e;
        const tilt = (Math.acos(Math.min(1, Math.abs(v[10]) / Math.hypot(v[8], v[9], v[10]))) * 180) / Math.PI;
        if (tilt >= n.minTiltDeg) return e;
      }
      return null;
    };
    const images = els.filter((el) => {
      if (el instanceof SVGElement) return el.tagName.toLowerCase() === "svg" && !el.parentElement.closest("svg");
      return ["IMG", "VIDEO", "CANVAS"].includes(el.tagName) || /url\(/.test(cs(el).backgroundImage);
    });
    for (const el of images) {
      // The layout box, before any transform.
      const area = el instanceof HTMLElement ? el.offsetWidth * el.offsetHeight : el.clientWidth * el.clientHeight;
      if (!shown(el) || area < n.minImageAreaPx) continue;
      const by = tiltOf(el);
      if (by) {
        mark("tilted-product", by === el ? selectorOf(el) : `${selectorOf(el)} (turned by ${selectorOf(by)})`);
        break;
      }
    }
  }

  // ---- faded-marquee ----
  {
    const n = N["faded-marquee"];
    const logosIn = (el) => [...el.querySelectorAll("img, svg, [role=img]")].filter((x) => !(x.tagName.toLowerCase() === "svg" && x.parentElement.closest("svg"))).length;
    const fades = (el) =>
      hasGradient(maskOf(cs(el))) ||
      parts(el).some(({ s, pseudo }) => pseudo && hasGradient(s.backgroundImage) && colorsIn(s.backgroundImage).some((c) => c[3] === 0));
    for (const loop of loops) {
      if (loop.pseudo || logosIn(loop.el) < n.minLogos) continue;
      let faded = null;
      for (let e = loop.el; e && e !== document.body; e = e.parentElement) {
        if (fades(e)) {
          faded = e;
          break;
        }
        if (e !== loop.el && /hidden|clip/.test(cs(e).overflowX)) break;
      }
      if (faded) {
        mark("faded-marquee", `${selectorOf(loop.el)} faded by ${selectorOf(faded)}`);
        break;
      }
    }
  }

  // ---- pricing-trio ----
  {
    const n = N["pricing-trio"];
    const PRICE = new RegExp(D["pricing-trio"].price.value, D["pricing-trio"].price.flags);
    const look = (el) => {
      const s = cs(el);
      return [s.backgroundColor, s.backgroundImage, s.borderTopColor, s.borderTopWidth, s.boxShadow, s.outlineStyle, s.outlineColor, s.transform].join("|");
    };
    for (const el of els) {
      const kids = [...el.children].filter(shown);
      if (kids.length !== 3) continue;
      const rects = kids.map(rectOf);
      if (Math.max(...rects.map((r) => r.top)) - Math.min(...rects.map((r) => r.top)) > n.maxRowOffsetPx) continue;
      const widths = kids.map((k) => k.offsetWidth);
      const widest = Math.max(...widths);
      if (widest === 0 || (widest - Math.min(...widths)) / widest > n.maxWidthDiff) continue;
      if (!kids.every((k) => PRICE.test(k.textContent))) continue;
      const [a, b, c] = kids.map(look);
      if (a === c && b !== a) {
        mark("pricing-trio", `${selectorOf(el)}, middle ${selectorOf(kids[1])}`);
        break;
      }
    }
  }

  // ---- same-entrance ----
  // Animations whose keyframes could not be read: none running and a sheet from another origin unread.
  let unreadKeyframes = 0;
  {
    const n = N["same-entrance"];
    const marked = [...document.querySelectorAll("[data-piece]")].filter(shown);
    const sections = marked.length ? marked : [...document.querySelectorAll("section")].filter((s) => !s.parentElement.closest("section")).filter(shown);
    const MOVES = /^(opacity|transform|translate|scale|rotate)$/;
    // The properties the keyframes of a named animation change, from the style sheets (a finished animation is
    // no longer in getAnimations), else from the element's running animations; empty when unknown.
    let foreign = false;
    const keyframeProps = (el, name) => {
      const props = new Set();
      const walk = (rules) => {
        for (const rule of rules) {
          if (rule instanceof CSSKeyframesRule && rule.name === name) {
            for (const frame of rule.cssRules) for (let i = 0; i < frame.style.length; i += 1) props.add(frame.style[i]);
          } else if (rule.cssRules) walk(rule.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try {
          walk(sheet.cssRules);
        } catch {
          // A sheet from another origin cannot be read.
          foreign = true;
        }
      }
      if (props.size === 0) {
        for (const a of el.getAnimations()) {
          if (a.animationName !== name) continue;
          for (const frame of a.effect.getKeyframes()) for (const k of Object.keys(frame)) props.add(k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
        }
      }
      return props;
    };
    const list = (v) => String(v).split(",").map((x) => x.trim());
    const at = (values, i) => values[i % values.length];
    // An entrance: a nonzero-duration animation that ends (or a scroll-driven one) whose keyframes move opacity
    // or transform, else a nonzero-duration transition of opacity, transform or all.
    const entrance = (el) => {
      if (!el) return null;
      const s = cs(el);
      const names = list(s.animationName);
      for (let i = 0; i < names.length; i += 1) {
        const name = names[i];
        if (name === "none" || at(list(s.animationIterationCount), i) === "infinite") continue;
        const timeline = at(list(s.animationTimeline || "auto"), i);
        const duration = at(list(s.animationDuration), i);
        if (timeline === "auto" && !(parseFloat(duration) > 0)) continue;
        const props = keyframeProps(el, name);
        if (props.size === 0 && foreign) unreadKeyframes += 1;
        if (![...props].some((p) => MOVES.test(p))) continue;
        return `${timeline === "auto" ? "animation" : "scroll"} ${name} ${duration}`;
      }
      // Each moving property with its own duration, so two transitions of the same properties at other speeds differ.
      const durations = list(s.transitionDuration);
      const moving = list(s.transitionProperty)
        .map((p, i) => [p, at(durations, i)])
        .filter(([p, d]) => /^(opacity|transform|translate|scale|rotate|all)$/.test(p) && parseFloat(d) > 0);
      if (moving.length) return `transition ${moving.map(([p, d]) => `${p} ${d}`).join(" ")}`;
      return null;
    };
    if (sections.length >= n.minSections) {
      const signs = sections.map((sec) => entrance(sec) ?? entrance(sec.firstElementChild));
      if (signs.every((x) => x !== null && x === signs[0])) mark("same-entrance", `${sections.length} sections, ${signs[0]}`);
    }
  }

  // ---- shimmer-heading ----
  if (firstHeading) {
    const hit = [firstHeading, ...firstHeading.querySelectorAll("*")].find((el) => {
      const s = cs(el);
      const clip = `${s.backgroundClip} ${s.getPropertyValue("-webkit-background-clip")}`;
      if (/\btext\b/.test(clip) && hasGradient(s.backgroundImage)) return true;
      return hasGradient(maskOf(s)) && s.animationName !== "none";
    });
    if (hit) mark("shimmer-heading", hit === firstHeading ? selectorOf(hit) : `${selectorOf(hit)} in ${selectorOf(firstHeading)}`);
  }

  // ---- border-beams ----
  {
    const n = N["border-beams"];
    const cards = new Set();
    for (const loop of loops) {
      const s = cs(loop.el, loop.pseudo);
      const paints = hasGradient(s.backgroundImage) || hasGradient(s.borderImageSource);
      const shaped = maskOf(s) !== "none" || (s.offsetPath && s.offsetPath !== "none");
      if (!paints || !shaped) continue;
      // A beam on an absolutely placed child belongs to the child's parent; on the element or its pseudo, to it.
      const card = !loop.pseudo && s.position === "absolute" && loop.el.parentElement ? loop.el.parentElement : loop.el;
      cards.add(card);
    }
    if (cards.size >= n.minCards) mark("border-beams", [...cards].slice(0, 4).map(selectorOf).join(", "));
  }

  // ---- animated-bento ----
  {
    const n = N["animated-bento"];
    for (const el of els) {
      if (!/grid/.test(cs(el).display)) continue;
      const cells = [...el.children].filter(shown);
      if (cells.length < n.minCells) continue;
      const areas = cells.map((c) => c.offsetWidth * c.offsetHeight).filter((a) => a > 0);
      if (areas.length < n.minCells || Math.max(...areas) / Math.min(...areas) < n.minSizeRatio) continue;
      const names = cells.map((c) => loops.find((l) => c === l.el || c.contains(l.el))?.name ?? null).filter((x) => x !== null);
      const distinct = new Set(names).size;
      if (names.length / cells.length > n.mostShare && distinct / names.length > n.mostShare) {
        mark("animated-bento", `${selectorOf(el)}, ${names.length} of ${cells.length} cards loop, ${distinct} animations`);
        break;
      }
    }
  }

  // ---- frozen-look facts: surfaces, their radii, borders and shadows ----
  const f = opts.frozen;
  const surfaces = [];
  for (const el of els) {
    if (!shown(el)) continue;
    const r = rectOf(el);
    if (r.width > f.maxSurfaceWidth * vw || r.width * r.height < f.minSurfaceAreaPx) continue;
    const s = cs(el);
    const sides = ["Top", "Right", "Bottom", "Left"].map((k) => (s[`border${k}Style`] === "none" ? 0 : parseFloat(s[`border${k}Width`]) || 0));
    const bordered = sides.every((w) => w > 0);
    const own = bgOf(el);
    const filled = own[3] > 0 && own.join(",") !== (el.parentElement ? effectiveBg(el.parentElement).join(",") : "");
    const shadow = s.boxShadow !== "none" || /drop-shadow\(/.test(s.filter);
    if (!bordered && !filled && !shadow) continue;
    const raw = s.borderTopLeftRadius;
    const radius = Math.round((parseFloat(raw) * (raw.endsWith("%") ? r.width / 100 : 1)) / f.radiusStepPx) * f.radiusStepPx;
    surfaces.push({ radius, hairline: bordered && sides.every((w) => w <= f.hairlinePx), shadow });
  }
  const radii = [...new Set(surfaces.map((x) => x.radius))].sort((a, b) => a - b);
  const frozen = {
    surfaces: surfaces.length,
    radii,
    oneRadius: surfaces.length > 0 && radii.length === 1,
    hairline: surfaces.length > 0 && surfaces.every((x) => x.hairline),
    elevation: surfaces.some((x) => x.shadow),
  };

  return { sequence, elements, hero, fonts, markers, ground, glows, frozen, capped, total: all.length, unreadKeyframes };
}

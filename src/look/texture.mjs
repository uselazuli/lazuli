// The textures of the look, drawn by the kit: a CSS gradient over the Brand tokens, or a small inline SVG tile
// made here, which repeats at its own size as a background image. Never a file from elsewhere. The tiles are a
// mid grey at a low opacity, so they read on light and dark paper alike.

const svgUrl = (svg) =>
  `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/%20/g, " ").replace(/%3D/g, "=").replace(/%3A/g, ":").replace(/%2F/g, "/").replace(/%22/g, "'")}")`;
const tile = (size, body) => svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${body}</svg>`);
const GREY = 'fill="#808080"';

// The side in px of each drawn tile, as it repeats on the page (the cliché reader compares it with its tile limit).
const TILE_PX = { grain: 160, halftone: 8, grid: 24, dither: 2 };

const TEXTURES = {
  plain: "none",
  // Grain: fractal noise turned into a faint grey speckle.
  grain: tile(
    TILE_PX.grain,
    '<filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/>' +
      '<feColorMatrix values="0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0.1 0"/></filter>' +
      '<rect width="160" height="160" filter="url(#g)"/>',
  ),
  // Halftone: a dot screen, each row offset by half a step.
  halftone: tile(TILE_PX.halftone, `<g ${GREY} fill-opacity="0.16"><circle cx="2" cy="2" r="1.3"/><circle cx="6" cy="6" r="1.3"/></g>`),
  // Grid: a hairline every 24 px both ways.
  grid: tile(TILE_PX.grid, `<path d="M0 0.5H24M0.5 0V24" stroke="#808080" stroke-opacity="0.14" fill="none"/>`),
  // Mesh: three soft fields of the action and accent colors.
  mesh:
    "radial-gradient(60% 50% at 15% 20%, color-mix(in oklab, var(--lz-action) 22%, transparent), transparent 70%), " +
    "radial-gradient(50% 60% at 85% 30%, color-mix(in oklab, var(--lz-accent, var(--lz-action)) 18%, transparent), transparent 70%), " +
    "radial-gradient(70% 50% at 50% 100%, color-mix(in oklab, var(--lz-action) 12%, transparent), transparent 70%)",
  // Dither: a two-by-two checker of single pixels.
  dither: tile(TILE_PX.dither, `<g ${GREY} fill-opacity="0.12"><rect width="1" height="1"/><rect x="1" y="1" width="1" height="1"/></g>`),
};

export const TEXTURE_NAMES = Object.keys(TEXTURES);

// The CSS value of a texture by name; undefined for a name the kit does not draw.
export function drawTexture(name) {
  return TEXTURES[name];
}

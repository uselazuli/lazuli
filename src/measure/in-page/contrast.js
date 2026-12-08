// Evaluated inside the page as one expression: an IIFE that returns { lin, lum, ratio } over { r, g, b } in
// 0 to 255 (WCAG 2 relative luminance and contrast ratio). Interpolated as an argument value by the color and
// symbol measurers, so it runs under a page CSP with no eval. Plain script, no imports, no trailing semicolon.
(() => {
  const lin = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lum = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (x, y) => {
    const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
    return (hi + 0.05) / (lo + 0.05);
  };
  return { lin, lum, ratio };
})()

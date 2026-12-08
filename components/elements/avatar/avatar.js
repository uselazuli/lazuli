// The avatar shows its initials when its photo cannot load: the face (the root of a single avatar, or a face of a
// group) gets data-state="fallback" and the CSS takes the photo away. A photo that loads later (a new src) clears it.
{
  for (const img of document.querySelectorAll('[data-element="avatar"] img[data-part="photo"]')) {
    const face = img.closest('[data-part="face"]') ?? img.closest('[data-element="avatar"]');
    if (!face || img.hasAttribute("data-lz-ready")) continue;
    img.setAttribute("data-lz-ready", "");
    const fall = () => face.setAttribute("data-state", "fallback");
    img.addEventListener("error", fall);
    img.addEventListener("load", () => face.removeAttribute("data-state"));
    // An image that failed before this script ran fires no more events: decode() rejects for it.
    if (img.complete) img.decode().catch(() => (img.naturalWidth === 0 ? fall() : undefined));
  }
}

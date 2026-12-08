// The card. Spotlight and tilt: lazuliMotion.pointer writes --lz-px and --lz-py on the card, which the CSS reads; it
// is off on touch, on coarse pointers and under reduced motion, and with no runtime the light simply rests where the
// CSS puts it and the card stays flat. Flip: the turn button (hidden in the markup, so with no script both faces
// show one after the other) is shown; pressing it (click, Enter or Space, the browser's own) turns the card between
// data-state="front" and "back". The button's label is true on each side: on the front it names what the back holds
// (turn-label), on the back it names the way back (turn-back-label); only one of the two is shown, so the button's
// name is always the one in view. The button carries the turn as aria-expanded (true while the back is in view), which
// a screen reader says when the button is pressed; there is no live region, which would say the turn a second time.
// The face out of sight is inert and aria-hidden, so Tab and assistive technology reach only the face in view; focus
// stays on the button, outside the faces.
for (const el of document.querySelectorAll('[data-element="card"]')) {
  if (el.hasAttribute("data-lz-ready")) continue;
  const form = el.getAttribute("data-form");
  if (form === "spotlight" || form === "tilt") {
    el.setAttribute("data-lz-ready", "");
    window.lazuliMotion?.pointer(el);
    continue;
  }
  if (form !== "flip") continue;
  const turn = el.querySelector(':scope > [data-part="turn"]');
  const front = el.querySelector(':scope > [data-part="faces"] > [data-part="front"]');
  const back = el.querySelector(':scope > [data-part="faces"] > [data-part="back"]');
  const toBack = turn?.querySelector('[data-part="turn-label"]');
  const toFront = turn?.querySelector('[data-part="turn-back-label"]');
  if (!turn || !front || !back || !toBack || !toFront) continue;
  el.setAttribute("data-lz-ready", "");
  const show = (onBack) => {
    el.setAttribute("data-state", onBack ? "back" : "front");
    toBack.hidden = onBack;
    toFront.hidden = !onBack;
    turn.setAttribute("aria-expanded", String(onBack));
    for (const [face, away] of [[front, onBack], [back, !onBack]]) {
      face.inert = away;
      if (away) face.setAttribute("aria-hidden", "true");
      else face.removeAttribute("aria-hidden");
    }
  };
  show(el.getAttribute("data-state") === "back");
  turn.hidden = false;
  turn.addEventListener("click", () => show(el.getAttribute("data-state") !== "back"));
}

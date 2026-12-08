// The marquee runs through the motion runtime's marquee: it builds the loop in the belt and adds the pause control at
// its start (a button: Enter or Space pauses and plays; its word comes from data-lz-pause and data-lz-play). The loop
// pauses while the pointer is over the band or focus is inside it, and starts paused under reduced motion or the still
// axis. This script starts it and says on the root whether the band plays (data-state="playing" or "paused"), so the
// control can show its mark. With no runtime or no script the items wrap in rows and nothing moves.
{
  for (const root of document.querySelectorAll('[data-element="marquee"]')) {
    const belt = root.querySelector('[data-part="belt"]');
    if (root.hasAttribute("data-lz-ready") || !belt || typeof window.lazuliMotion?.marquee !== "function") continue;
    root.setAttribute("data-lz-ready", "");
    const button = window.lazuliMotion.marquee(belt);
    const play = belt.dataset.lzPlay || "Play";
    const sync = () => root.setAttribute("data-state", button.textContent === play ? "paused" : "playing");
    new MutationObserver(sync).observe(button, { childList: true, characterData: true, subtree: true });
    sync();
  }
}

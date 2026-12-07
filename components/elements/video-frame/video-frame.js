// The video frame. With no script the native controls show on the poster and the plate stays hidden. The script shows
// the plate in their place (data-state="poster"); pressing it (click, Enter or Space, the browser's own) turns the
// native controls back on, moves focus to the film and plays it, with sound only because a person asked
// (data-state="playing"). Nothing plays by itself: the film has no autoplay and loads nothing before that press. If
// the browser refuses to play, the native controls stay, so the person can try them. A film started from the native
// controls (a script that ran late) hides the plate too. A film that cannot load puts its download link (the video's
// own fallback) in a line under the frame, so the person is never left with a dead player.
for (const el of document.querySelectorAll('[data-element="video-frame"]')) {
  if (el.hasAttribute("data-lz-ready")) continue;
  const video = el.querySelector('[data-part="video"]');
  const play = el.querySelector('[data-part="play"]');
  if (!video || !play) continue;
  el.setAttribute("data-lz-ready", "");
  const handOver = () => {
    video.controls = true;
    play.hidden = true;
    el.setAttribute("data-state", "playing");
  };
  const failed = () => {
    handOver();
    const link = video.querySelector("a[href]");
    if (!link || el.querySelector('[data-part="fallback"]')) return;
    const line = document.createElement("p");
    line.setAttribute("data-part", "fallback");
    line.append(link.cloneNode(true));
    el.append(line);
  };
  video.addEventListener("play", handOver);
  video.addEventListener("error", failed);
  const sources = video.querySelectorAll("source");
  sources[sources.length - 1]?.addEventListener("error", failed);
  if (!video.paused) {
    handOver();
    continue;
  }
  video.controls = false;
  play.hidden = false;
  el.setAttribute("data-state", "poster");
  play.addEventListener("click", () => {
    const hadFocus = document.activeElement === play;
    handOver();
    if (!video.hasAttribute("tabindex")) video.tabIndex = 0;
    if (hadFocus || document.activeElement === document.body) video.focus({ preventScroll: true });
    video.play()?.catch?.(() => {});
  });
}

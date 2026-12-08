// The carousel follows the WAI-ARIA carousel pattern: the section is a carousel with a name, each slide a group named
// by its place ("n of m"). The script shows the control row (under the track; above it in the rotating form, so the
// pause control comes first in reading and Tab order): previous and next (Enter or Space; each
// is aria-disabled at its end in the slides form, and wraps round in the rotating form), the place in the set
// (data-counter: {n} and {total}, a polite live region from after the first place is written, so the start is not
// announced; off while the slides rotate) and the rail. A slide glides into
// place over --lz-dur-3 along --lz-ease-in-out; under reduced motion or the still axis it changes at once. Scrolling
// the track by hand, by touch or with the arrow keys moves the place along with it.
// The rotating form moves on by itself every ROTATE ms; its first control pauses and plays (named by data-pause and
// data-play, the root's data-state says which). The rotation stops for as long as the pointer is over the carousel,
// stops for good when keyboard focus comes in from outside (until the play control is pressed), and starts paused
// under reduced motion or the still axis. With no script the track scrolls and the controls are not shown.
{
  // How long a slide shows in the rotating form, in ms (our claim: long enough to read a title and a line).
  const ROTATE = 7000;
  const REDUCE = "(prefers-reduced-motion: reduce)";
  const still = () => window.lazuliMotion?.prefersStill?.() ?? (matchMedia(REDUCE).matches || document.documentElement.getAttribute("data-lz-motion") === "still");
  const ms = (el, name) => {
    const m = /^(-?[\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue(name).trim());
    return m ? Math.max(0, parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1)) : 0;
  };
  // A timing with the curve of a token and no target: its progress drives a glide or a rotation.
  const timing = (duration, easing, target = null, frames = null) => {
    for (const ease of [easing, "ease-in-out"]) {
      try {
        const a = new Animation(new KeyframeEffect(target, frames, { duration, easing: ease || "linear", fill: "none" }), document.timeline);
        a.play();
        return a;
      } catch {}
    }
    return null;
  };

  for (const root of document.querySelectorAll('[data-element="carousel"]')) {
    const track = root.querySelector('[data-part="track"]');
    const slides = track ? [...track.querySelectorAll('[data-part="slide"]')] : [];
    const controls = root.querySelector('[data-part="controls"]');
    if (root.hasAttribute("data-lz-ready") || slides.length === 0 || !controls) continue;
    root.setAttribute("data-lz-ready", "");
    controls.hidden = false;
    const counter = root.querySelector('[data-part="counter"]');
    const rail = root.querySelector('[data-part="rail"]');
    const previous = root.querySelector('[data-part="previous"]');
    const next = root.querySelector('[data-part="next"]');
    const rotate = root.querySelector('[data-part="rotate"]');
    const ticks = slides.map(() => {
      const tick = document.createElement("span");
      tick.setAttribute("data-part", "tick");
      const fill = document.createElement("span");
      fill.setAttribute("data-part", "fill");
      tick.append(fill);
      rail?.append(tick);
      return tick;
    });
    const rtl = () => getComputedStyle(track).direction === "rtl";
    // Whether the page sets the slides to snap to the center (scroll-snap-align: center), read on the first slide.
    const centered = () => getComputedStyle(slides[0]).scrollSnapAlign.split(" ").pop() === "center";
    // How far the track scrolls to bring slide i to its start edge, from where it is; to the middle of the track
    // when the slides snap to the center, so a press lands where a swipe snaps. A caller reading many slides passes
    // the alignment and the direction, read once.
    const offset = (i, mid = centered(), back = rtl()) => {
      const t = track.getBoundingClientRect();
      const s = slides[i].getBoundingClientRect();
      const end = track.scrollWidth - track.clientWidth;
      const to = track.scrollLeft + (mid ? (s.left + s.right - t.left - t.right) / 2 : back ? s.right - t.right : s.left - t.left);
      return back ? Math.min(0, Math.max(-end, to)) : Math.min(end, Math.max(0, to));
    };
    const nearest = () => {
      const mid = centered();
      const back = rtl();
      const away = slides.map((_, i) => Math.abs(offset(i, mid, back) - track.scrollLeft));
      let best = 0;
      away.forEach((d, i) => {
        if (d < away[best]) best = i;
      });
      // At the end of the track the last slide is the place, even when it cannot reach the start edge.
      const end = track.scrollWidth - track.clientWidth;
      if (end > 0 && Math.abs(Math.abs(track.scrollLeft) - end) < 2) best = slides.length - 1;
      return best;
    };

    let current = -1;
    let glide = null;
    let frame = 0;
    const rotating = root.dataset.form === "rotating" && rotate !== null;
    let paused = still();
    let hovered = false;
    let clock = null;

    const show = (i) => {
      const moved = i !== current;
      current = i;
      slides.forEach((s, n) => s.toggleAttribute("data-current", n === i));
      ticks.forEach((t, n) => (n === i ? t.setAttribute("data-state", "current") : t.removeAttribute("data-state")));
      if (counter) counter.textContent = (root.dataset.counter || "{n} of {total}").replace("{n}", i + 1).replace("{total}", slides.length);
      if (!rotating) {
        previous?.setAttribute("aria-disabled", String(i === 0));
        next?.setAttribute("aria-disabled", String(i === slides.length - 1));
      }
      if (moved && rotating) restart();
    };

    const land = () => {
      track.removeAttribute("data-state");
      glide = null;
    };
    const go = (i) => {
      const count = slides.length;
      const to = rotating ? (i + count) % count : Math.min(count - 1, Math.max(0, i));
      if (to === current) return;
      const from = track.scrollLeft;
      const target = offset(to);
      glide?.cancel();
      cancelAnimationFrame(frame);
      show(to);
      const t = still() ? null : timing(ms(root, "--lz-dur-3"), getComputedStyle(root).getPropertyValue("--lz-ease-in-out").trim());
      if (!t) {
        track.scrollLeft = target;
        land();
        return;
      }
      glide = t;
      track.setAttribute("data-state", "moving");
      const step = () => {
        if (glide !== t) return;
        const p = t.effect.getComputedTiming().progress;
        if (p === null || t.playState === "finished") {
          track.scrollLeft = target;
          land();
          return;
        }
        track.scrollLeft = from + (target - from) * p;
        frame = requestAnimationFrame(step);
      };
      step();
    };

    // The rotation: the current rule's fill runs for ROTATE ms (a timing with no target under reduced motion), and
    // when it ends the next slide comes.
    const running = () => rotating && !paused && !hovered;
    const restart = () => {
      clock?.cancel();
      clock = null;
      if (!rotating) return;
      const fill = ticks[current]?.querySelector('[data-part="fill"]');
      clock = timing(ROTATE, "linear", still() ? null : fill, still() ? null : { transform: ["scaleX(0)", "scaleX(1)"] });
      if (!clock) return;
      clock.onfinish = () => go(current + 1);
      if (!running()) clock.pause();
    };
    const sync = () => {
      if (!rotating) return;
      root.setAttribute("data-state", paused ? "paused" : "playing");
      rotate.setAttribute("aria-label", (paused ? root.dataset.play : root.dataset.pause) || rotate.getAttribute("aria-label"));
      counter?.setAttribute("aria-live", paused ? "polite" : "off");
      if (!clock) return;
      if (running()) clock.play();
      else clock.pause();
    };

    previous?.addEventListener("click", () => {
      if (previous.getAttribute("aria-disabled") !== "true") go(current - 1);
    });
    next?.addEventListener("click", () => {
      if (next.getAttribute("aria-disabled") !== "true") go(current + 1);
    });
    // A scroll by hand moves the place once it settles; a glide's own scroll is left alone.
    let settle = 0;
    track.addEventListener("scroll", () => {
      if (glide) return;
      clearTimeout(settle);
      settle = setTimeout(() => {
        // The glide's last scroll lands after it ends: on the same slide nothing moved, and nothing is written.
        if (glide) return;
        const at = nearest();
        if (at !== current) show(at);
      }, 80);
    });
    if (rotating) {
      rotate.addEventListener("click", () => {
        paused = !paused;
        sync();
      });
      root.addEventListener("pointerenter", () => {
        hovered = true;
        sync();
      });
      root.addEventListener("pointerleave", () => {
        hovered = false;
        sync();
      });
      // Keyboard focus coming in from outside stops the rotation; moving focus inside, or a click, does not.
      root.addEventListener("focusin", (e) => {
        if ((e.relatedTarget && root.contains(e.relatedTarget)) || !e.target.matches(":focus-visible")) return;
        paused = true;
        sync();
      });
      matchMedia(REDUCE).addEventListener("change", (e) => {
        if (!e.matches) return;
        paused = true;
        restart();
        sync();
      });
    }
    show(nearest());
    if (!rotating) counter?.setAttribute("aria-live", "polite");
    restart();
    sync();
  }
}

// Records which transitions and animations start on an element, from events rather than from a sample of
// getAnimations(). A sample taken right after an action can land a frame before the motion starts or after it has
// ended, and a loaded machine moves it either way; a listener installed before the action misses nothing. Motion a
// script starts with element.animate() fires no event, so that call is recorded too.
//
//   await watchMotion(page, '[data-part="drawer"]');   // before the action
//   await opener.click();
//   const props = await motionSeen(page);              // after it: the property or animation names that ran

// `selector` names the element whose own motion is recorded (pseudo-elements are left out); with `subtree` the
// motion of everything inside it counts too. Calling it again starts a new recording.
export async function watchMotion(page, selector, { subtree = false } = {}) {
  await page.evaluate(
    ([sel, deep]) => {
      const watch = (window.__lazuliWatch ??= {});
      watch.seen = new Set();
      watch.matches = (el) => el instanceof Element && (el.matches(sel) || (deep && el.closest(sel) !== null));
      if (watch.installed) return;
      watch.installed = true;
      for (const type of ["transitionrun", "animationstart"]) {
        document.addEventListener(type, (e) => { if (e.pseudoElement === "" && watch.matches(e.target)) watch.seen.add(e.propertyName ?? e.animationName); }, true);
      }
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (watch.matches(this)) {
          const list = Array.isArray(frames) ? frames : frames ? [frames] : [];
          for (const frame of list) for (const key of Object.keys(frame)) if (!["offset", "easing", "composite"].includes(key)) watch.seen.add(key);
        }
        return animate.call(this, frames, options);
      };
    },
    [selector, subtree],
  );
}

// The sorted names recorded since watchMotion. Waits (bounded) for the first one, then two more frames so the rest of
// the same style change has been reported. With `none` it only waits those frames, for a check that nothing moved.
export async function motionSeen(page, { none = false } = {}) {
  if (!none) await page.waitForFunction(() => window.__lazuliWatch.seen.size > 0, null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return page.evaluate(() => [...window.__lazuliWatch.seen].sort());
}

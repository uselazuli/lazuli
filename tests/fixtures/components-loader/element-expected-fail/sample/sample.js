// Marks each sample once the runtime is there, so a page can tell the script ran.
for (const el of document.querySelectorAll('[data-element="sample"]')) {
  el.dataset.still = String(window.lazuliMotion.prefersStill());
}

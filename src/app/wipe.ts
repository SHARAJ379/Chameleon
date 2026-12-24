const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Sweeps a band in the format's color over the page. Called once a new page is already there, so
 * nothing ever waits for it. The look is in index.css.
 *
 * It is a view transition without pictures of the pages: the browser would show those instead of
 * the real page, and ignore every tap until the end.
 */
export function wipe(): void {
  // Older browsers don't have it.
  if (!('startViewTransition' in document) || reducedMotion.matches || document.hidden) return;
  // Skipped when the next one starts, or when the tab is hidden. Nothing is lost.
  document.startViewTransition(() => undefined).ready.catch(() => undefined);
}

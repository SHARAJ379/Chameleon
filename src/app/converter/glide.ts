const DURATION = 450;

/**
 * Scrolls down until all of this element can be seen, with some room below it. It ends at once if the
 * person scrolls, touches the screen or presses a key: browsers let their own smooth scrolling go on.
 */
export function glideTo(element: Element, room: number): void {
  const { top, bottom } = element.getBoundingClientRect();
  // Never under the header, where that stays at the top of the window.
  const covered = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const distance = Math.min(top - covered, bottom + room - document.documentElement.clientHeight);
  if (distance <= 0) return;
  const from = window.scrollY;
  const scroll = (share: number) => {
    window.scrollTo({ top: from + distance * share, behavior: 'instant' });
  };
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    scroll(1);
    return;
  }

  const over = new AbortController();
  for (const type of ['wheel', 'pointerdown', 'keydown']) {
    window.addEventListener(
      type,
      () => {
        over.abort();
      },
      { passive: true, signal: over.signal },
    );
  }
  const start = performance.now();
  const step = (now: number) => {
    if (over.signal.aborted) return;
    const time = Math.min(1, Math.max(0, (now - start) / DURATION));
    scroll(1 - (1 - time) ** 3);
    if (time < 1) requestAnimationFrame(step);
    else over.abort();
  };
  requestAnimationFrame(step);
}

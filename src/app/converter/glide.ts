const DURATION = 450;

/** Where the header stays at the top of the window, the stylesheet leaves room for it. */
const headerOver = (element: Element) => parseFloat(getComputedStyle(element).scrollMarginTop);

/** Scrolls down until all of this element can be seen, with some room below it. */
export function glideTo(element: Element, room: number): void {
  const { top, bottom } = element.getBoundingClientRect();
  const height = document.documentElement.clientHeight;
  const distance = Math.min(top - headerOver(element), bottom + room - height);
  if (distance > 0) glideBy(distance);
}

/**
 * Scrolls up or down, no further than it takes, until this file and the bar with Convert can be
 * seen. If there isn't room for both, Convert comes first. The bar is the last thing in the settings,
 * and stays at the bottom of the window while they are on the screen.
 */
export function glideToFile(file: Element, settings: Element, bar: Element, room: number): void {
  const header = headerOver(file);
  const height = document.documentElement.clientHeight;
  const isSeen = ({ top, bottom }: { top: number; bottom: number }) =>
    top >= header && bottom <= height;
  const [card, now] = [file.getBoundingClientRect(), bar.getBoundingClientRect()];
  if (isSeen(card) && isSeen(now)) return;
  // Where the bar is once the page has scrolled past the settings.
  const { bottom } = settings.getBoundingClientRect();
  const place = { top: bottom - now.height, bottom };
  const both = { top: Math.min(card.top, place.top), bottom: Math.max(card.bottom, place.bottom) };
  const fits = both.bottom - both.top <= height - header;
  if (!fits && isSeen(now)) return;
  const goal = fits ? both : place;
  const above = goal.top - header;
  glideBy(above < 0 ? above : Math.min(above, Math.max(0, goal.bottom + room - height)));
}

/**
 * It ends at once if the person scrolls, touches the screen or presses a key: browsers let their own
 * smooth scrolling go on.
 */
function glideBy(distance: number): void {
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

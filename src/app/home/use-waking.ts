import { useEffect, type RefObject } from 'react';

/** What counts as near, in pixels around the drawing. */
const NEAR = 110;
/** How long the eyes stay open after the last time that somebody was near. */
const AWAKE = 2500;

/**
 * Wakes the Pip in this element when a pointer comes near, or a tap, or the keyboard gets to the
 * link beside him. Where nothing hovers, scrolling to him is coming near. The eyes turn to what woke
 * him. He falls asleep again by himself. With reduced motion he sleeps on.
 */
export function useWaking(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const nap = ref.current;
    const drawing = nap?.querySelector('svg');
    const link = nap?.parentElement?.querySelector('a');
    if (nap == null || drawing == null || link == null) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const cannotHover = matchMedia('(hover: none)');
    let doze: ReturnType<typeof setTimeout> | undefined;

    const wake = (x: number, y: number) => {
      if (calm.matches) return;
      const { left, top, width, height } = drawing.getBoundingClientRect();
      // His face is on the left of the drawing.
      const [dx, dy] = [x - left - width * 0.31, y - top - height * 0.68];
      const far = Math.max(Math.hypot(dx, dy), width * 0.2);
      nap.style.setProperty('--look-x', (dx / far).toFixed(2));
      nap.style.setProperty('--look-y', (dy / far).toFixed(2));
      nap.dataset['awake'] = '';
      clearTimeout(doze);
      doze = setTimeout(() => {
        delete nap.dataset['awake'];
      }, AWAKE);
    };
    const wakeForLink = () => {
      const { left, top, width, height } = link.getBoundingClientRect();
      wake(left + width / 2, top + height / 2);
    };
    const pointed = ({ clientX, clientY, target }: PointerEvent) => {
      const { left, top, right, bottom } = drawing.getBoundingClientRect();
      const beside = Math.max(left - clientX, clientX - right, top - clientY, clientY - bottom);
      const atLink = target instanceof Node && link.contains(target);
      if (beside < NEAR || atLink) wake(clientX, clientY);
    };

    // Only while he is on the screen.
    const listening = new AbortController();
    const stage = new IntersectionObserver(([entry]) => {
      const here = entry?.isIntersecting ?? false;
      for (const type of ['pointermove', 'pointerup'] as const) {
        if (here) addEventListener(type, pointed, { passive: true, signal: listening.signal });
        else removeEventListener(type, pointed);
      }
    });
    stage.observe(drawing);
    const middle = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting === true && cannotHover.matches) wakeForLink();
      },
      { rootMargin: '0px 0px -20% 0px', threshold: 0.9 },
    );
    middle.observe(drawing);
    link.addEventListener('focus', wakeForLink);
    return () => {
      listening.abort();
      stage.disconnect();
      middle.disconnect();
      link.removeEventListener('focus', wakeForLink);
      clearTimeout(doze);
      delete nap.dataset['awake'];
    };
  }, [ref]);
}

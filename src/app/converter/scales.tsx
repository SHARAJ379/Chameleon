import { useRef, type PointerEvent as Pointed, type RefObject } from 'react';

/** A moving mouse starts a ring only now and then: this long after the last, and this far from it. */
const WAIT = 650;
const APART = 90;

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * A soft ring through the scales, from the pointer or a tap. It is drawn inside the scales' own
 * layer, so it can only be seen where they are: never behind a word.
 */
export function useRipple(): [RefObject<HTMLSpanElement | null>, (event: Pointed) => void] {
  const layer = useRef<HTMLSpanElement>(null);
  const last = useRef({ x: 0, y: 0, at: -WAIT });
  const ripple = (event: Pointed) => {
    const { type, pointerType, clientX: x, clientY: y, timeStamp: at } = event;
    if (layer.current === null || reducedMotion.matches) return;
    if (type === 'pointermove') {
      // A finger that moves is scrolling, so for touch screens only a tap counts.
      const before = last.current;
      if (pointerType === 'touch' || at - before.at < WAIT) return;
      if (Math.hypot(x - before.x, y - before.y) < APART) return;
    }
    last.current = { x, y, at };
    const { left, top } = layer.current.getBoundingClientRect();
    const ring = document.createElement('i');
    ring.style.left = `${String(x - left)}px`;
    ring.style.top = `${String(y - top)}px`;
    ring.addEventListener('animationend', () => {
      ring.remove();
    });
    layer.current.append(ring);
  };
  return [layer, ripple];
}

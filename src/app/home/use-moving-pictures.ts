import { useLayoutEffect, type RefObject } from 'react';
import './moving-pictures.css';

/**
 * Says on the element how the `.moving-picture`s in it play: with the scrolling, or once each, as
 * soon as they are reached, in browsers that can't tie an animation to the scrolling. With reduced
 * motion it says nothing, and every picture is complete from the start.
 */
export function useMovingPictures(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (root === null) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reached = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) target.setAttribute('data-reached', '');
        }
      },
      // Once they are a third of the way up the screen, or above it.
      { rootMargin: '9999% 0px -33% 0px' },
    );
    const choose = () => {
      reached.disconnect();
      delete root.dataset['moves'];
      if (calm.matches) return;
      if (CSS.supports('animation-timeline: view()')) {
        root.dataset['moves'] = 'scroll';
      } else {
        root.dataset['moves'] = 'time';
        for (const picture of root.querySelectorAll('.moving-picture')) reached.observe(picture);
      }
    };
    choose();
    calm.addEventListener('change', choose);
    return () => {
      calm.removeEventListener('change', choose);
      reached.disconnect();
    };
  }, [ref]);
}

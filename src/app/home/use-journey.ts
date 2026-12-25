import { useLayoutEffect, type RefObject } from 'react';

/** How long the story takes where it can't follow the scrolling, in milliseconds. */
const STORY = 3200;

/**
 * Says on the element how Pip travels: with the page, where the browser can tie an animation to the
 * scrolling, or in steps. With reduced motion it says nothing, and everything is a still picture.
 */
export function useJourney(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (root === null) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let stop: (() => void) | undefined;
    const choose = () => {
      stop?.();
      stop = undefined;
      delete root.dataset['motion'];
      if (calm.matches) return;
      const follows =
        CSS.supports('animation-timeline: view()') && CSS.supports('timeline-scope: --a');
      root.dataset['motion'] = follows ? 'scroll' : 'steps';
      stop = follows ? showNearby(root) : goInSteps(root);
    };
    choose();
    calm.addEventListener('change', choose);
    return () => {
      calm.removeEventListener('change', choose);
      stop?.();
    };
  }, [ref]);
}

/**
 * Every section has a climbing Pip of its own, and moving one costs time in every frame, also where
 * nobody sees him. So this marks the sections that are near the screen, and only those have theirs.
 */
function showNearby(root: HTMLElement): () => void {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        target.toggleAttribute('data-near', isIntersecting);
      }
    },
    { rootMargin: '25% 0px' },
  );
  const grounds = root.querySelectorAll('.ground');
  for (const ground of grounds) observer.observe(ground);
  return () => {
    observer.disconnect();
    for (const ground of grounds) ground.removeAttribute('data-near');
  };
}

/** For browsers that can't tie an animation to the scrolling: what is on the screen says what plays. */
function goInSteps(root: HTMLElement): () => void {
  const observers: IntersectionObserver[] = [];
  const reached = new Set<Element>();
  /** Remembers which of the elements are in a part of the screen, and says when that changes. */
  const watch = (elements: Iterable<Element>, rootMargin: string, changed: () => void) => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) reached.add(target);
          else reached.delete(target);
        }
        changed();
      },
      { rootMargin },
    );
    for (const element of elements) observer.observe(element);
    observers.push(observer);
  };

  // While the story or a side branch is in the upper half of the screen, Pip is there, and otherwise
  // on the way. If there are two, he is at the later one. In the end he goes to sleep.
  const places = [...root.querySelectorAll('.story, .seat, .nap')];
  const sit = () => {
    const here = places.filter((place) => reached.has(place)).at(-1);
    for (const place of places) place.toggleAttribute('data-here', place === here);
    root.toggleAttribute('data-seated', here !== undefined);
  };
  watch(places.slice(0, -1), '-6% 0px -45% 0px', sit);
  watch(places.slice(-1), '9999% 0px -12% 0px', sit);

  // The story plays up to the last mark that is above the middle of the screen, or back to it.
  const story = root.querySelector('.story');
  const marks = [...root.querySelectorAll('.story-mark')];
  let [time, goal, last, frame] = [0, 0, 0, 0];
  const play = (now: number) => {
    const step = last === 0 ? 0 : now - last;
    last = now;
    time = goal > time ? Math.min(goal, time + step) : Math.max(goal, time - step);
    for (const animation of story?.getAnimations({ subtree: true }) ?? []) {
      if (animation instanceof CSSAnimation) animation.currentTime = time;
    }
    frame = time === goal ? 0 : requestAnimationFrame(play);
    if (frame === 0) last = 0;
  };
  watch(marks, '9999% 0px -50% 0px', () => {
    const passed = marks.filter((mark) => reached.has(mark)).length;
    goal = STORY * ([0, 0.32, 0.69, 1][passed] ?? 1);
    if (frame === 0) frame = requestAnimationFrame(play);
  });

  return () => {
    for (const observer of observers) observer.disconnect();
    cancelAnimationFrame(frame);
    root.removeAttribute('data-seated');
    for (const place of places) place.removeAttribute('data-here');
  };
}

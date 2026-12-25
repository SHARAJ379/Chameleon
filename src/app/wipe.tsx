import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';
import { toolAt } from './tools.ts';
import './wipe.css';

const LENGTH = 280;
/** Whoever goes on this soon has no use for another one. It also keeps them from flickering. */
const SOON = 400;

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Whether the browser has already slid the old page away itself, as phones do after a swipe from the
 * edge. One that doesn't say may have. This has to know before the router shows the page.
 */
let slid = false;
addEventListener(
  'popstate',
  (event) => {
    slid = !('hasUAVisualTransition' in event) || event.hasUAVisualTransition;
  },
  { capture: true },
);

/**
 * From one tool to the next, a sheet in the color of its category is over the new page from its first
 * frame on, and sweeps off it. The page is there all the time: nothing waits for this, and taps go
 * through it. The view transitions of browsers can hide a page like this too, but lose taps: Chromium
 * all along, Firefox while it gets ready, and WebKit while it runs.
 */
export function Wipe() {
  const sheet = useRef<HTMLElement>(null);
  const tool = toolAt(useLocation().pathname);
  const returned = useNavigationType() === NavigationType.Pop;
  const before = useRef({ tool, at: -SOON });
  /** Asking the element for this would make the browser work out the styles of the new page first. */
  const sweep = useRef<Animation>(null);

  // In the same frame as the page, so that nobody sees one without the other.
  useLayoutEffect(() => {
    const last = before.current;
    if (sheet.current === null || tool === last.tool) return;
    before.current = { tool, at: performance.now() };
    sweep.current?.cancel();
    if (tool === undefined || calm.matches || (returned && slid)) return;
    if (before.current.at - last.at < SOON) return;
    sweep.current = sheet.current.animate(
      { transform: ['translateX(0) skewX(-12deg)', 'translateX(100%) skewX(-12deg)'] },
      { duration: LENGTH, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' },
    );
  }, [tool, returned]);

  return (
    <div className="wipe" aria-hidden="true">
      <i ref={sheet} data-category={tool?.category} />
    </div>
  );
}

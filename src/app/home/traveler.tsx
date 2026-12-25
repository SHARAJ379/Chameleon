import { useDeferredValue, useId } from 'react';
import { PipClimbing } from '@/ui/mascot/pip-climbing.tsx';
import { PatternFill, type Pattern } from '@/ui/mascot/pip-pattern.tsx';

/**
 * Pip on the way to the next section, always at the same height on the screen, so that scrolling is
 * what makes him climb. Each section has a Pip of its own, in its color and pattern, and shows him
 * only within its edges. Where two sections meet, he is half of one and half of the other.
 *
 * Nobody sees him before the page is scrolled, so he is drawn after the rest of it. All at once would
 * keep a slow phone busy for longer, and a tap would have to wait.
 */
export function Traveler({ pattern }: { pattern?: Pattern }) {
  const id = useId();
  const drawn = useDeferredValue(true, false);
  return (
    <div className="way" aria-hidden="true">
      <div className="traveler camouflaged">
        {drawn && (
          <PipClimbing {...(pattern !== undefined && { print: `url(#${id})` })}>
            {pattern !== undefined && <PatternFill id={id} pattern={pattern} />}
          </PipClimbing>
        )}
      </div>
    </div>
  );
}

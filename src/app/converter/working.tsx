import { useEffect, useState } from 'react';
import type { Stage } from '@/engine/types.ts';
import { announce } from '@/ui/announce.tsx';

const STAGES: Readonly<Record<Stage, string>> = {
  opening: 'Opening the file',
  adjusting: 'Preparing the picture',
  saving: 'Making the new file',
  checking: 'Checking the new file',
};

const PATIENCE = 'Large photos can take a little while.';

/**
 * Shows that a file is being worked on, and what is being done. There is no percentage, because
 * the codecs don't say how far along they are.
 */
export function Working({ name, stage }: { name: string; stage: Stage }) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsSlow(true);
      announce(PATIENCE);
    }, 3000);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  return (
    <>
      <div role="progressbar" aria-label={`Converting ${name}`} className="working-bar mt-2">
        <span />
      </div>
      <p className="mt-1 text-sm">
        {STAGES[stage]}
        {isSlow ? `. ${PATIENCE}` : '…'}
      </p>
    </>
  );
}

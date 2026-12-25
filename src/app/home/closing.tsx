import { ArrowUp } from 'lucide-react';
import { useRef } from 'react';
import { PipAsleep } from '@/ui/mascot/pip-asleep.tsx';
import { LongLimb } from './branch.tsx';
import { Ground } from './ground.tsx';
import { useWaking } from './use-waking.ts';
import './closing.css';

export function Closing() {
  const nap = useRef<HTMLDivElement>(null);
  useWaking(nap);
  return (
    <Ground id="closing-heading" color="night">
      <div className="closing">
        <div>
          <h2 id="closing-heading">Pip naps until you have a file.</h2>
          <a href="#drop-heading" className="big-button focus-ring">
            <ArrowUp className="size-6" aria-hidden="true" />
            Convert a file
          </a>
        </div>
        <div ref={nap} className="nap">
          <PipAsleep />
          <LongLimb />
        </div>
      </div>
    </Ground>
  );
}

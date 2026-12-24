import { ArrowUp } from 'lucide-react';
import { PipAsleep } from '@/ui/mascot/pip-asleep.tsx';
import { LongLimb } from './branch.tsx';
import { Ground } from './ground.tsx';
import './closing.css';

export function Closing() {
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
        <div className="nap eyes-shut">
          <PipAsleep />
          <LongLimb />
        </div>
      </div>
    </Ground>
  );
}

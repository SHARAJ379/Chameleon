import { useId, type CSSProperties, type ReactNode } from 'react';
import type { Skin } from '@/ui/appearance.ts';
import { PatternFill, type Pattern } from '@/ui/mascot/pip-pattern.tsx';
import type { Pose } from '@/ui/mascot/pip-pose.ts';
import { Pip } from '@/ui/mascot/pip.tsx';

/*
 * One branch for the whole page. It stays in the page's right margin, so it never covers anything,
 * and it leaves every section where it enters the next, so that the pieces join.
 */

/** Where it goes, in hundredths of its own width and thousandths of the section's height. */
const WAYS = {
  start: 'M91 30C94 260 92 700 92 1000',
  sway: 'M92 0C92 160 95.5 260 91 420S92 820 92 1000',
  end: 'M92 0C92 300 94 700 92 1000',
} as const;

function Bark({ d }: { d: string }) {
  return (
    <>
      <path d={d} className="bark" />
      <path d={d} className="grain" />
    </>
  );
}

export function Trunk({ way = 'sway' }: { way?: keyof typeof WAYS }) {
  return (
    <svg className="trunk" viewBox="0 0 100 1000" preserveAspectRatio="none" aria-hidden="true">
      <Bark d={WAYS[way]} />
    </svg>
  );
}

/** Where it begins, beside the privacy panel. */
export function BranchTip() {
  return (
    <div className="branch-tip" aria-hidden="true">
      <Trunk way="start" />
      <i className="leaf" />
      <i className="leaf" />
    </div>
  );
}

/** A side branch for Pip to hold. Its right end is always inside the trunk. */
export function Limb({ className = '' }: { className?: string }) {
  return (
    <div className={`limb ${className}`} aria-hidden="true">
      <svg viewBox="0 0 600 70" preserveAspectRatio="none">
        <Bark d="M600 62C560 60 520 22 440 20S220 26 14 18" />
      </svg>
      <i className="leaf leaf-a" />
      <i className="leaf leaf-b" />
    </div>
  );
}

/** The last side branch, for sleeping on. The trunk ends in it. */
export function LongLimb() {
  return (
    <div className="long-limb" aria-hidden="true">
      <svg viewBox="0 0 1000 120" preserveAspectRatio="none">
        <Bark d="M1000 6C960 6 930 40 840 42S420 34 40 52" />
      </svg>
      <i className="leaf leaf-a" />
      <i className="leaf leaf-b" />
    </div>
  );
}

/** Pip on a side branch, in the color of what is behind him. */
export function Perched({
  pose = {},
  pattern = 'stripes',
  skin,
  className = '',
  children,
}: {
  pose?: Partial<Pose>;
  pattern?: Pattern | 'stripes';
  /** The color to wear, if not that of the section. */
  skin?: Skin;
  className?: string;
  children?: ReactNode;
}) {
  const id = useId();
  const paint = `url(#${id})`;
  // A ripple is the skin itself. The other patterns are on top of it.
  const worn =
    pattern === 'ripple'
      ? { style: { '--pip-skin': paint } as CSSProperties }
      : pattern === 'stripes'
        ? {}
        : { print: paint };
  return (
    <div className={`perched camouflaged ${className}`} data-skin={skin} aria-hidden="true">
      <Pip skin="webp" pose={pose} {...worn}>
        {pattern !== 'stripes' && <PatternFill id={id} pattern={pattern} />}
      </Pip>
      {children}
    </div>
  );
}

/** From the mouth of the Pip that holds it, to something on the left. */
export function Tongue() {
  return (
    <svg viewBox="-16 -28 480 428" className="tongue" aria-hidden="true">
      <path d="M170 224Q60 244 -62 196" stroke="#c93a5b" strokeWidth="27" />
      <path d="M170 224Q60 244 -62 196" stroke="#f0708b" strokeWidth="17" />
      <circle cx="-70" cy="193" r="24" fill="#f0708b" stroke="#c93a5b" strokeWidth="5" />
    </svg>
  );
}

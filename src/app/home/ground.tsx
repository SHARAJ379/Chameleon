import type { ReactNode } from 'react';
import type { Skin } from '@/ui/appearance.ts';
import type { Pattern } from '@/ui/mascot/pip-pattern.tsx';
import { Trunk } from './branch.tsx';
import { Traveler } from './traveler.tsx';

/** A section as wide as the screen, in a color of its own, with its piece of the branch. */
export function Ground({
  id,
  color,
  pattern,
  children,
}: {
  /** Of the heading that names the section. */
  id: string;
  color: Skin | 'pale' | 'night';
  /** What Pip wears on the way through. Stripes, if there is none. */
  pattern?: Pattern;
  children: ReactNode;
}) {
  const skin = color === 'pale' || color === 'night' ? undefined : color;
  return (
    <section aria-labelledby={id} className="ground" data-ground={color} data-skin={skin}>
      <Trunk way={color === 'night' ? 'end' : 'sway'} />
      {color !== 'night' && <Traveler {...(pattern !== undefined && { pattern })} />}
      {children}
    </section>
  );
}

import type { ReactNode } from 'react';
import type { Skin } from '@/ui/appearance.ts';
import { Trunk } from './branch.tsx';

/** A section as wide as the screen, in a color of its own, with its piece of the branch. */
export function Ground({
  id,
  color,
  children,
}: {
  /** Of the heading that names the section. */
  id: string;
  color: Skin | 'pale' | 'night';
  children: ReactNode;
}) {
  const skin = color === 'pale' || color === 'night' ? undefined : color;
  return (
    <section aria-labelledby={id} className="ground" data-ground={color} data-skin={skin}>
      <Trunk way={color === 'night' ? 'end' : 'sway'} />
      {children}
    </section>
  );
}

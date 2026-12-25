import { useEffect, useRef, useState } from 'react';
import { useAppearance, type Skin } from '@/ui/appearance.ts';
import type { Point, Snack } from '@/ui/mascot/pip-motion.ts';
import { Bark } from '../home/bark.tsx';
import { useConverter } from './store.ts';
import { TreeMotion } from './tree-motion.ts';
import './file-tree.css';

/*
 * A branch that reaches into the free space beside the headline, with files hanging from it like
 * leaves. It is only for show: it takes no room, no taps, and is never on top of a word.
 */

/** What hangs there, from the end of the branch to the screen's edge. */
const FILES: readonly { label: string; skin: Skin | 'pale' | 'paper' }[] = [
  { label: 'JPG', skin: 'jpg' },
  { label: 'PNG', skin: 'png' },
  { label: 'HEIC', skin: 'pale' },
  { label: 'PDF', skin: 'paper' },
  { label: 'WebP', skin: 'webp' },
];

/** The wood for each size of the page. Zero is the right edge of the text, and left is negative. */
const WOOD = {
  tiny: ['M400 161C120 161 60 171 10 167S-80 161 -113 172'],
  phone: ['M400 -2C120 -2 40 8 12 5S-30 3 -48 8'],
  large: ['M400 -4C160 -4 60 8 20 6S-80 4 -114 16'],
  tablet: ['M900 2C300 0 80 16 10 14S-170 10 -220 26'],
  wide: ['M900 2C300 0 80 16 10 14S-230 8 -298 28'],
  small: ['M1600 -6C700 -8 300 6 60 8S-240 24 -350 14S-440 8 -478 20'],
  medium: [
    'M1600 -6C700 -8 300 6 60 8S-240 24 -360 13S-520 4 -588 22',
    'M-398 14C-382 60 -402 104 -388 138S-330 160 -296 168',
    'M-393 118C-394 150 -396 172 -402 184',
  ],
  full: [
    'M1600 -6C700 -8 300 6 60 8S-240 24 -360 13S-600 0 -702 22',
    'M-402 14C-386 60 -406 104 -392 138S-336 160 -306 168',
    'M-397 118C-398 156 -414 178 -436 188',
  ],
} as const;

/** The tree on the page, for Pip to eat from. */
let motion: TreeMotion | null = null;

/** Whether it has grown already. It does that once each time that the site is opened. */
let grown = false;

/** A card for Pip, if there is one that he can get from there. */
export const offerCard = (mouth: Point): Snack | null => motion?.offer(mouth) ?? null;

export function FileTree() {
  const tree = useRef<HTMLDivElement>(null);
  const [grows] = useState(() => !grown);

  useEffect(() => {
    if (tree.current === null) return;
    grown = true;
    const mine = new TreeMotion(tree.current, useAppearance.getState().skin);
    motion = mine;
    // Still while a file is held or being caught, when every frame counts, and once files are added.
    const hush = () => {
      mine.hush(useConverter.getState().items.length > 0 || useAppearance.getState().worn !== null);
    };
    hush();
    const stops = [
      useConverter.subscribe(hush),
      useAppearance.subscribe(({ skin }, before) => {
        if (skin !== before.skin) mine.wear(skin);
        hush();
      }),
    ];
    return () => {
      for (const stop of stops) stop();
      mine.destroy();
      motion = null;
    };
  }, []);

  return (
    <div ref={tree} className="file-tree" data-grow={grows ? '' : undefined} aria-hidden="true">
      {FILES.map(({ label, skin }) => (
        <div key={label} className={`hanging hanging-${label.toLowerCase()}`}>
          <div className="swing">
            <i className="stem" />
            <div className="file" data-skin={skin}>
              {skin === 'paper' ? <Page /> : <Picture />}
              {/* Set by CSS, so that decoration adds no words to the page. */}
              <b data-label={label} />
            </div>
          </div>
        </div>
      ))}
      <svg className="wood">
        {Object.entries(WOOD).map(([size, [bough, ...twigs]]) => (
          <g key={size} className={`wood-${size}`}>
            {twigs.map((d) => (
              <Bark key={d} d={d} className="twig" />
            ))}
            <Bark d={bough} />
          </g>
        ))}
      </svg>
      <i className="leaf leaf-1" />
      <i className="leaf leaf-2" />
      <i className="leaf leaf-3" />
    </div>
  );
}

function Picture() {
  return (
    <svg viewBox="0 0 64 48">
      <rect className="pip-light" width="64" height="48" />
      <circle cx="46" cy="14" r="7" fill="#fff" />
      <path className="pip-dark" d="M0 40C12 20 24 20 36 36S56 34 64 28V48H0Z" />
      <path className="pip-line" d="M0 48V44C18 34 40 38 64 42V48Z" />
    </svg>
  );
}

function Page() {
  return (
    <svg viewBox="0 0 64 48">
      <path
        d="M6 8H44M6 20H58M6 32H52M6 44H36"
        stroke="#10231b"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}

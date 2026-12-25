import type { Skin } from '@/ui/appearance.ts';
import { Bark } from '../home/bark.tsx';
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
  tiny: ['M400 154C120 154 60 164 10 160S-80 154 -116 166'],
  phone: ['M400 -2C120 -2 40 8 12 5S-30 3 -50 8'],
  large: ['M400 -4C160 -4 60 8 20 6S-80 4 -114 16'],
  tablet: ['M900 2C300 0 80 16 10 14S-170 10 -220 26'],
  wide: ['M900 2C300 0 80 16 10 14S-230 8 -298 28'],
  small: [
    'M1600 -6C700 -8 300 6 60 8S-240 24 -350 14S-440 8 -478 20',
    'M-382 14C-368 60 -386 104 -374 138S-322 160 -286 166',
    'M-378 122C-378 150 -374 176 -374 190',
  ],
  medium: [
    'M1600 -6C700 -8 300 6 60 8S-240 24 -360 13S-520 4 -588 22',
    'M-386 14C-370 60 -390 104 -376 138S-330 160 -296 168',
    'M-381 118C-384 150 -390 172 -402 184',
  ],
  full: [
    'M1600 -6C700 -8 300 6 60 8S-240 24 -360 13S-600 0 -702 22',
    'M-390 14C-374 60 -394 104 -380 138S-336 160 -306 168',
    'M-385 118C-388 156 -410 178 -436 188',
  ],
} as const;

export function FileTree() {
  return (
    <div className="file-tree" aria-hidden="true">
      {FILES.map(({ label, skin }) => (
        <div key={label} className={`hanging hanging-${label.toLowerCase()}`}>
          <i className="stem" />
          <div className="file" data-skin={skin}>
            {skin === 'paper' ? <Page /> : <Picture />}
            <b>{label}</b>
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

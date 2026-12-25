import type { ReactNode } from 'react';
import { Garden, type Palette } from './garden.tsx';

/*
 * What each big tile's tool does, in one small picture that moves as it comes up the screen. All of it
 * is decoration, and what is drawn here is how each one ends.
 *
 * The parts are pictures of the same size on top of each other. Moving a whole picture costs next to
 * nothing, and moving something inside one makes the browser draw it again.
 */

const INK = '#10231b';

function Art({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return (
    <span
      className="tile-art moving-picture"
      style={{ aspectRatio: `${String(width)} / ${String(height)}` }}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

/** One of the parts. */
function Part({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 260 190" className={className}>
      {children}
    </svg>
  );
}

/** The garden in the color of each format. */
const BANDS: readonly { skin: string; label: string; colors: Palette }[] = [
  {
    skin: 'jpg',
    label: 'JPG',
    colors: {
      sky: '#f1d7a5',
      sun: '#ffd282',
      far: '#d1a842',
      near: '#9d7916',
      stem: '#3a2a08',
      leaf: '#524b18',
      petals: '#dd8835',
    },
  },
  {
    skin: 'png',
    label: 'PNG',
    colors: {
      sky: '#b2e7fb',
      sun: '#bce3de',
      far: '#5dc6dc',
      near: '#2a97ae',
      stem: '#042630',
      leaf: '#0a708b',
      petals: '#6aa6cf',
    },
  },
  {
    skin: 'webp',
    label: 'WebP',
    colors: {
      sky: '#a4f9c4',
      sun: '#acf6a3',
      far: '#64d382',
      near: '#31a454',
      stem: '#10231b',
      leaf: '#1f5f35',
      petals: '#8fdf7c',
    },
  },
  {
    skin: 'avif',
    label: 'AVIF',
    colors: {
      sky: '#f1cce3',
      sun: '#ffc5c5',
      far: '#da8fad',
      near: '#d26695',
      stem: '#3b1426',
      leaf: '#a64c6e',
      petals: '#f07ab0',
    },
  },
];

/** One picture, in four formats. Each one comes in over the one before it. */
export function ConvertArt() {
  return (
    <Art width={520} height={290}>
      {BANDS.map(({ skin, label, colors }, i) => {
        const picture = (
          <svg key={skin} viewBox="0 0 520 290" className="moves" data-skin={skin}>
            <g transform={`translate(-6 ${String(-74 + (i % 2) * 14)}) scale(4.45)`}>
              <Garden colors={colors} />
            </g>
            <rect y="236" width="520" height="60" fill={INK} />
            <text x={i * 130 + 60} y="273" textAnchor="middle" className="art-label">
              {label}
            </text>
          </svg>
        );
        return i === 0 ? (
          picture
        ) : (
          <span key={skin} className="band moves">
            <span>{picture}</span>
          </span>
        );
      })}
    </Art>
  );
}

function Page({
  place,
  width = 92,
  height = 122,
  children,
}: {
  place: string;
  width?: number;
  height?: number;
  children: ReactNode;
}) {
  const [w, h] = [String(width), String(height)];
  const fold = String(width - 24);
  return (
    <g transform={place} className="art-page">
      <path
        d={`M18 0H${fold}L${w} 24V${String(height - 18)}Q${w} ${h} ${String(width - 18)} ${h}H4Q0 ${h} 0 ${String(height - 4)}V18Q0 0 18 0Z`}
      />
      <path d={`M${fold} 0V24H${w}`} fill="none" />
      {children}
    </g>
  );
}

const Lines = ({ d }: { d: string }) => (
  <path d={d} stroke={INK} strokeWidth="6" strokeLinecap="round" opacity="0.75" />
);

/** A page that is pressed together. */
export function CompressArt() {
  return (
    <Art width={260} height={190}>
      <Part>
        <path
          d="M82 8H164L188 32V182H72V18Q72 8 82 8Z"
          fill="none"
          stroke={INK}
          strokeWidth="3.5"
          strokeDasharray="3 10"
          strokeLinecap="round"
          opacity="0.6"
        />
        <path
          d="M130 16V36M120 28L130 38L140 28"
          stroke={INK}
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Part>
      <Part className="page-whole moves">
        <path
          d="M82 8H164L188 32V182H72V18Q72 8 82 8Z"
          fill="#fff"
          stroke={INK}
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <Lines d="M88 43H172M88 78H167M88 112H172M88 147H138" />
      </Part>
      <Part className="page-pressed moves">
        <path
          d="M66 82L58 92L66 102L58 112L66 122L58 132H202L194 122L202 112L194 102L202 92L194 82Z"
          fill="#fff"
          stroke={INK}
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M78 92H182M78 102H176M78 112H182M78 122H140"
          stroke={INK}
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.75"
        />
      </Part>
      <Part className="press-down moves">
        <path d="M32 58Q32 48 44 48H228Q216 74 196 74H32Z" fill={INK} />
      </Part>
      <Part className="press-up moves">
        <path d="M228 156Q228 166 216 166H32Q44 140 64 140H228Z" fill={INK} />
      </Part>
    </Art>
  );
}

/** Pages and a picture that become one. */
export function MergeArt() {
  return (
    <Art width={260} height={190}>
      <Part className="merge-left moves">
        <g data-skin="avif">
          <Page place="translate(18 42) rotate(-15 46 61)">
            <Lines d="M16 42h60M16 58h60M16 74h60M16 90h33" />
          </Page>
        </g>
      </Part>
      <Part className="merge-right moves">
        <g transform="translate(150 50) rotate(14 46 60)">
          <rect width="98" height="112" rx="8" fill="#fff" stroke={INK} strokeWidth="4" />
          <svg
            x="8"
            y="8"
            width="82"
            height="72"
            viewBox="12 0 96 84"
            preserveAspectRatio="xMidYMid slice"
          >
            <Garden />
          </svg>
        </g>
      </Part>
      <Part className="merge-middle moves">
        <Page place="translate(84 22)" width={98} height={140}>
          <Lines d="M16 42h64M16 58h64M16 74h64M16 90h64M16 106h35" />
        </Page>
        <path d="M96 176h74" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      </Part>
    </Art>
  );
}

/** A name being written. */
export function SignArt() {
  return (
    <Art width={260} height={190}>
      <Part>
        <path
          d="M22 26H238V150Q238 172 216 172H22Z"
          fill="#fff"
          stroke={INK}
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M42 52h120M42 70h84"
          stroke={INK}
          strokeWidth="6"
          strokeLinecap="round"
          opacity="0.3"
        />
        <path
          d="M44 146h170"
          stroke={INK}
          strokeWidth="3"
          strokeDasharray="2 8"
          strokeLinecap="round"
        />
      </Part>
      <Part className="signature">
        {NAME.map((d) => (
          <path
            key={d}
            className="drawn moves"
            pathLength="1"
            d={d}
            fill="none"
            stroke={INK}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {/* It goes along the same lines, in tool-tiles.css. */}
        <g className="pen moves" transform="translate(190 122)" data-skin="webp">
          <g transform="rotate(38)">
            <path d="M0 0L-10 -26H10Z" fill={INK} />
            <path
              d="M-10 -26H10V-88Q10 -100 0 -100Q-10 -100 -10 -88Z"
              className="art-skin"
              stroke={INK}
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path d="M-10 -76H10" stroke={INK} strokeWidth="4" />
          </g>
        </g>
      </Part>
    </Art>
  );
}

/** The name on the page: three lines, and between them the pen is lifted. */
const NAME = [
  'M58 142C60 108 66 90 78 90C96 90 90 118 66 118C84 116 96 118 98 134C102 118 108 116 108 130C110 140 118 134 120 118',
  'M120 104v2',
  'M122 160C126 134 130 118 142 116C156 116 152 138 132 134C152 138 166 130 190 122',
];

const TAGS = [
  {
    word: 'Location',
    x: 208,
    y: 26,
    icon: 'M4 0a7 7 0 0 1 7 7c0 5-7 12-7 12s-7-7-7-12a7 7 0 0 1 7-7Z',
  },
  { word: 'Device', x: 236, y: 78, icon: 'M-5 4h4l2-3h6l2 3h4v12h-18Z' },
  {
    word: 'Author',
    x: 208,
    y: 130,
    icon: 'M4 0a5 5 0 1 1 0 10a5 5 0 0 1 0-10ZM-5 19q0-8 9-8t9 8Z',
  },
];

/** A photo, and what it gives away until that is crossed out. */
export function HiddenArt() {
  return (
    <Art width={400} height={190}>
      <svg viewBox="0 0 400 190">
        <g transform="translate(16 22) rotate(-3 80 70)">
          <rect width="172" height="142" rx="10" fill="#fff" />
          <svg
            x="10"
            y="10"
            width="152"
            height="122"
            viewBox="0 0 120 90"
            preserveAspectRatio="xMidYMid slice"
          >
            <Garden />
          </svg>
        </g>
      </svg>
      {TAGS.map(({ word, x, y, icon }, i) => (
        <svg key={word} viewBox="0 0 400 190" className="hidden-tag moves" data-skin="avif">
          <path
            d={`M178 ${String(52 + i * 40)}Q${String(x - 10)} ${String(y + 34)} ${String(x)} ${String(y + 17)}`}
            className="art-thread"
            strokeDasharray="2 7"
          />
          <g transform={`translate(${String(x)} ${String(y)})`}>
            <path
              d="M14 0H132Q146 0 146 14V34H14L0 17Z"
              className="art-thread"
              strokeDasharray="6 6"
            />
            <path d={icon} transform="translate(26 7)" className="art-tag" />
            <text x="48" y="23.5" className="art-tag">
              {word}
            </text>
            <path d="M44 17.5H124" pathLength="1" className="art-strike drawn moves" />
          </g>
        </svg>
      ))}
    </Art>
  );
}

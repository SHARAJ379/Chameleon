import type { ReactNode } from 'react';
import { frame, IDLE, TAIL } from './pip-pose.ts';
import { Head } from './pip.tsx';

const LOOKING_AHEAD = frame({
  ...IDLE,
  smile: 20,
  wide: 34,
  leftX: -0.55,
  leftY: 0.75,
  rightX: -0.35,
  rightY: 0.85,
});

const BODY =
  'M120 122C152 122 170 164 170 210C170 262 150 300 120 304C90 300 70 262 70 210C70 164 88 122 120 122Z';

/** The left hand and foot: how the leg bends on its way to the branch, and the toes that hold it. */
const HOLDS = [
  { part: 'foot', d: 'M90 150Q48 134 66 100L98 86M98 86l25 -7M98 86l24 9' },
  { part: 'hand', d: 'M86 222Q38 262 44 340Q50 394 96 404M96 404l26 -6M96 404l25 11' },
] as const;

const VIEW = {
  viewBox: '-6 -40 252 470',
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** One hand and the foot on the other side, which move together. */
function Holds({ hand, className }: { hand: 'left' | 'right'; className: string }) {
  return (
    <svg {...VIEW} className={className} aria-hidden="true">
      {HOLDS.map(({ part, d }) => (
        <g
          key={part}
          transform={(part === 'hand') === (hand === 'left') ? '' : 'translate(240 0) scale(-1 1)'}
        >
          <path className="pip-dark-line" strokeWidth="27" d={d} />
          <path className="pip-skin-line" strokeWidth="13" d={d} />
        </g>
      ))}
    </svg>
  );
}

/**
 * Pip on the way down a branch, head first, seen from above. The branch is at 120. `print` is painted
 * on the body and the tail instead of the stripes, as on Pip.
 *
 * He turns his face to the page, so both eyes are on the screen where its edge cuts off a part of him.
 *
 * Three pictures on top of each other. Moving a whole picture costs next to nothing, and moving
 * something inside one makes the browser draw it again.
 */
export function PipClimbing({ print, children }: { print?: string; children?: ReactNode }) {
  return (
    <>
      <Holds hand="left" className="reach" />
      <Holds hand="right" className="reach reach-late" />
      <svg {...VIEW} aria-hidden="true">
        {children}
        <g transform="translate(122 146) rotate(-50) scale(0.72) translate(-240 -386)">
          <path className="pip-skin" d={TAIL.ribbon} />
          {print === undefined ? (
            <path className="pip-dark" d={TAIL.stripes} />
          ) : (
            <path d={TAIL.ribbon} fill={print} />
          )}
        </g>
        <path className="pip-skin" d={BODY} />
        {print === undefined ? (
          <path
            className="pip-dark"
            d="M76 172Q104 170 116 184Q98 196 73 192ZM74 214Q104 210 116 224Q98 238 78 236ZM164 172Q136 170 124 184Q142 196 167 192ZM166 214Q136 210 124 224Q142 238 162 236Z"
          />
        ) : (
          <path d={BODY} fill={print} />
        )}
        <g transform="translate(90 238) rotate(16) scale(0.58) translate(-190 0)">
          <Head parts={LOOKING_AHEAD} />
        </g>
      </svg>
    </>
  );
}

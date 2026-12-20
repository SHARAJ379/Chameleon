import { useId } from 'react';
import { BODY, CREST, HEAD, TAIL } from './shapes.ts';

const INK = '#10231b';

export const VIEW_BOX = '0 0 520 400';
/** Where the tongue comes out, in the drawing's own units. */
export const MOUTH = { x: 456, y: 214 };

interface MascotProps {
  className?: string;
  /** Runs the branch out past the right edge, for containers that crop it. */
  longBranch?: boolean;
}

/**
 * The chameleon. Parts with `skin-fill` and `skin-line` take the current format color, and
 * `data-wave` staggers them so a color change travels from the head to the tail.
 */
export function Mascot({ className, longBranch = false }: MascotProps) {
  const bodyClip = useId();
  const farLegs = 'M238 222L262 268L246 312M338 222L370 268L360 314';

  return (
    <svg
      viewBox={VIEW_BOX}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <clipPath id={bodyClip}>
        <path d={BODY} />
      </clipPath>

      <path
        className="branch"
        strokeWidth="19"
        d={`M24 342C150 322 300 342 498 314${longBranch ? 'S860 292 1400 330' : ''}`}
      />
      <path className="branch" strokeWidth="9" d="M428 324C446 336 452 348 453 360" />
      <path className="skin-fill" data-wave="5" d="M452 352c26-8 46 6 48 34c-28 6-48-8-48-34Z" />

      <path className="skin-line" data-wave="3" strokeWidth="24" d={farLegs} />
      <path stroke={INK} strokeOpacity="0.3" strokeWidth="24" d={farLegs} />

      {CREST.map(([x, y], index) => (
        <circle
          key={x}
          className="skin-fill"
          data-wave={4 - Math.round((index / CREST.length) * 3)}
          cx={x}
          cy={y}
          r="8.5"
        />
      ))}
      <path className="skin-fill" data-wave="4" d={TAIL} />
      <path className="skin-fill" data-wave="2" d={BODY} />
      <g clipPath={`url(#${bodyClip})`}>
        <path fill="#fff" fillOpacity="0.3" d="M150 262C196 200 300 200 360 262L350 300H140Z" />
        <path
          fill={INK}
          fillOpacity="0.16"
          d="M158 80q26 62 6 112q24-50 26-112ZM204 80q32 64 8 126q30-62 32-126ZM254 80q32 64 8 126q28-62 30-126Z"
        />
      </g>

      <g className="skin-line" data-wave="3">
        <path strokeWidth="28" d="M206 214L184 264L206 312" />
        <path strokeWidth="17" d="M206 314L193 336M206 314L221 334" />
      </g>
      <g className="skin-line" data-wave="1">
        <path strokeWidth="28" d="M308 226L284 270L308 306" />
        <path strokeWidth="17" d="M308 308L295 330M308 308L323 328" />
      </g>

      <path className="skin-fill" data-wave="0" d={HEAD} />
      <Face />
    </svg>
  );
}

function Face() {
  return (
    <>
      <path
        stroke="#fff"
        strokeOpacity="0.42"
        strokeWidth="9"
        d="M322 94C350 120 382 138 416 160"
      />
      <path
        stroke={INK}
        strokeWidth="7"
        d="M462 213C440 225 412 229 388 221C381 218 376 215 373 210"
      />
      <circle cx="449" cy="188" r="3.6" fill={INK} fillOpacity="0.55" />
      <circle cx="362" cy="166" r="37" fill="#fff" fillOpacity="0.36" />
      <g className="eye">
        <circle cx="364" cy="166" r="26" fill="#fff" />
        <g className="pupil">
          <circle cx="372" cy="164" r="14.5" fill={INK} />
          <circle cx="377" cy="159" r="4.5" fill="#fff" />
        </g>
      </g>
    </>
  );
}

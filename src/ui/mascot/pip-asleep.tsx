import { frame, IDLE, TAIL } from './pip-pose.ts';
import { Head } from './pip.tsx';

const CLOSED = frame({ ...IDLE, shut: 1, smile: 15, wide: 30 });

/**
 * Pip curled up along a branch, chin down, with the tail around the front. The branch is at 300. The
 * stylesheet of the page puts the head in its place, and opens the eyes.
 */
export function PipAsleep({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 640 372"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* The back, and its stripes. */}
      <path
        className="pip-skin"
        d="M136 306C96 306 118 176 160 140C210 96 274 76 356 78C490 82 566 190 556 268Q552 306 512 306Z"
      />
      <path
        className="pip-dark"
        d="M330 78Q352 124 346 168Q312 132 296 84ZM404 84Q416 134 402 178Q374 136 370 79ZM468 112Q468 160 446 196Q428 156 436 95ZM520 162Q508 206 480 228Q470 190 496 132Z"
      />
      {/* The tail comes around from behind and ends in its curl. */}
      <g transform="translate(150 -76) scale(0.96)">
        <path className="pip-dark-line" strokeWidth="13" d={TAIL.ribbon} />
        <path className="pip-skin" d={TAIL.ribbon} />
        <path className="pip-dark" d={TAIL.stripes} />
      </g>
      <g className="nap-head">
        <Head parts={CLOSED} />
      </g>
      {/* One hand under the chin, one that hangs. */}
      <path className="pip-dark-line" strokeWidth="27" d="M262 296Q300 292 322 304" />
      <path className="pip-dark-line" strokeWidth="25" d="M318 304V338M342 304V334" />
      <path className="pip-skin-line" strokeWidth="18" d="M318 304V338M342 304V334" />
    </svg>
  );
}

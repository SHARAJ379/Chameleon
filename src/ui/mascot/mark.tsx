import { CURL, HEAD } from './shapes.ts';

const INK = '#10231b';

interface MarkProps {
  className?: string;
  /** Overrides the format color, for icons drawn outside the app. */
  color?: string;
}

/** The logo: the same chameleon, curled into a C. Drawn with a big eye so it survives 16px. */
export function Mark({ className, color }: MarkProps) {
  return (
    <svg
      viewBox="0 0 512 512"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <g fill={color} className={color === undefined ? 'skin-fill' : undefined}>
        <path d={CURL} />
        <path transform="translate(-62 -44) scale(1.14)" d={HEAD} />
      </g>
      <circle cx="353" cy="145" r="41" fill="#fff" />
      <circle cx="363" cy="143" r="24" fill={INK} />
    </svg>
  );
}

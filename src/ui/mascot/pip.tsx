import { useId, type CSSProperties, type ReactNode, type Ref } from 'react';
import type { Skin } from '@/ui/appearance.ts';
import { EDGE, EYES, frame, IDLE, TAIL, VIEW, type Pose } from './pip-pose.ts';

const INK = '#10231b';

/**
 * The belly markings are lines of text, like a page. Each format sets them differently, and they
 * slide into their new places when it changes. Each line: where it starts, how long it is, which row.
 */
const LINES: Readonly<
  Record<Skin, readonly (readonly [x: number, length: number, row: number])[]>
> = {
  webp: [
    [0, 62, 0],
    [0, 44, 1],
    [0, 54, 2],
    [0, 30, 3],
  ],
  jpg: [
    [0, 26, 1],
    [14, 48, 0],
    [0, 62, 3],
    [32, 30, 2],
  ],
  png: [
    [0, 28, 0],
    [34, 28, 1],
    [0, 28, 2],
    [34, 28, 3],
  ],
  avif: [
    [10, 42, 3],
    [0, 62, 1],
    [20, 22, 2],
    [10, 42, 0],
  ],
};

const BODY = 'M88 430C84 316 116 236 190 236C264 236 296 316 292 430Z';

interface PipProps {
  className?: string;
  ref?: Ref<SVGSVGElement>;
  skin: Skin;
  pose?: Partial<Pose>;
  /** Painted on the body and the tail instead of the stripes. */
  print?: string;
  style?: CSSProperties;
  /** What a paint refers to, such as a pattern. */
  children?: ReactNode;
}

/**
 * The whole of Pip, for sitting on an edge. Whatever holds this must put its top edge at EDGE. Parts
 * with `data-part` are moved by pip-motion.ts; `data-wave` staggers a color change from head to tail.
 */
export function Pip({ className, ref, skin, pose, print, style, children }: PipProps) {
  const above = useId();
  const parts = frame({ ...IDLE, ...pose });
  return (
    <svg
      ref={ref}
      viewBox={Object.values(VIEW).join(' ')}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={style}
    >
      {children}
      <clipPath id={above}>
        <path d={`M-200 -200H700V${String(EDGE)}H-200Z`} />
      </clipPath>
      <g clipPath={`url(#${above})`}>
        <g data-part="body" {...parts.body}>
          <g data-part="tail" {...parts.tail}>
            <path className="pip-skin" data-wave="4" d={TAIL.ribbon} />
            {print === undefined ? (
              <path className="pip-dark" data-wave="5" d={TAIL.stripes} />
            ) : (
              <path d={TAIL.ribbon} fill={print} />
            )}
          </g>
          <path className="pip-skin" data-wave="2" d={BODY} />
          {/* Stripes that wrap around from the back, as on the tail. */}
          {print === undefined ? (
            <path
              className="pip-dark"
              data-wave="3"
              d="M134 254Q150 266 156 280Q136 280 119 272ZM107 292Q132 298 145 312Q122 318 97 316ZM93 336Q122 338 137 350Q116 360 88 360ZM246 254Q230 266 224 280Q244 280 261 272ZM273 292Q248 298 235 312Q258 318 283 316ZM287 336Q258 338 243 350Q264 360 292 360Z"
            />
          ) : (
            <path d={BODY} fill={print} />
          )}
          <g data-part="belly" {...parts.belly}>
            <path
              className="pip-light"
              data-wave="2"
              d="M140 430C134 320 154 262 190 262C226 262 246 320 240 430Z"
            />
            {LINES[skin].map(([x, length, row], index) => (
              <rect
                key={index}
                className="pip-line"
                x="159"
                y="286"
                width="62"
                height="9"
                style={{
                  transform: `translate(${String(x)}px, ${String(row * 19)}px) scaleX(${String(length / 62)})`,
                  transitionDelay: `${String(index * 45)}ms`,
                }}
              />
            ))}
          </g>
          <g data-part="head" {...parts.head}>
            <Head parts={parts} />
          </g>
        </g>
      </g>
      {(['left', 'right'] as const).map((side) => (
        <g key={side}>
          <path
            data-part={`${side}Arm`}
            className="pip-dark-line"
            data-wave="2"
            strokeWidth="27"
            {...parts[`${side}Arm`]}
          />
          <path
            data-part={`${side}Fingers`}
            className="pip-dark-line"
            data-wave="3"
            strokeWidth="25"
            {...parts[`${side}Fingers`]}
          />
          <path
            data-part={`${side}Fingers`}
            className="pip-skin-line"
            data-wave="3"
            strokeWidth="18"
            {...parts[`${side}Fingers`]}
          />
        </g>
      ))}
    </svg>
  );
}

/** The face and the tall crest. Also used alone, as the logo. */
export function Head({ parts = frame(IDLE) }: { parts?: ReturnType<typeof frame> }) {
  return (
    <>
      <path
        className="pip-skin"
        data-wave="0"
        d="M206 -2C230 30 256 82 268 132C286 192 268 262 190 262C112 262 94 192 112 132C122 86 158 26 206 -2Z"
      />
      {/* The crest: a tall ridge with chevrons, bent a little to one side. */}
      <path
        className="pip-dark"
        data-wave="1"
        d="M206 -2C223 21 241 54 253 88L192 170L127 88C141 54 170 20 206 -2Z"
      />
      <path
        className="pip-light"
        data-wave="1"
        d="M178 31L202 58L220 29L229 47L200 84L164 46ZM149 65L195 116L237 65L245 84L193 146L138 86Z"
      />
      <circle className="pip-dark" data-wave="0" cx="152" cy="196" r="5" />
      <circle className="pip-dark" data-wave="0" cx="228" cy="196" r="5" />
      <circle className="pip-dark" data-wave="0" cx="138" cy="206" r="3.5" />
      <circle className="pip-dark" data-wave="0" cx="242" cy="206" r="3.5" />
      <path data-part="mouth" fill={INK} stroke={INK} strokeWidth="7.5" {...parts.mouth} />
      <ellipse
        data-part="tongue"
        cx="190"
        cy="247"
        rx="26"
        ry="9"
        fill="#f0708b"
        {...parts.tongue}
      />
      {(['left', 'right'] as const).map((side) => (
        <g key={side} transform={`translate(${String(EYES[side].x)} ${String(EYES[side].y)})`}>
          <circle className="pip-dark" data-wave="0" r="47" />
          <circle className="pip-light" data-wave="0" r="39" />
          <g data-part={`${side}Eye`} {...parts[`${side}Eye`]}>
            <circle r="29" fill="#fff" />
            <g data-part={`${side}Pupil`} {...parts[`${side}Pupil`]}>
              <circle r="17" fill={INK} />
              <circle cx="6" cy="-6" r="5.2" fill="#fff" />
            </g>
          </g>
          <path
            data-part={`${side}Lid`}
            d="M-22 8Q0 -26 22 8"
            stroke={INK}
            strokeWidth="9"
            {...parts[`${side}Lid`]}
          />
        </g>
      ))}
    </>
  );
}

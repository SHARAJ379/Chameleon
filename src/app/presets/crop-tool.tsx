import {
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { Size } from '@/engine/image/raster.ts';
import type { Rect } from '@/engine/preset/types.ts';
import { move, resize, scale, type Corner, type Ratios } from './crop.ts';

const CORNERS: readonly [Corner, string, string][] = [
  ['nw', 'Top left', 'top-0 left-0 cursor-nwse-resize'],
  ['ne', 'Top right', 'top-0 left-full cursor-nesw-resize'],
  ['sw', 'Bottom left', 'top-full left-0 cursor-nesw-resize'],
  ['se', 'Bottom right', 'top-full left-full cursor-nwse-resize'],
];

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** As large as fits, up to its own size. Worked out from the shape, so it never waits for the picture. */
export function fit({ width, height }: Size, tallest: string): CSSProperties {
  const ratio = width / height;
  return {
    aspectRatio: ratio,
    width: `min(100%, ${String(width)}px, ${tallest} * ${String(ratio)})`,
  };
}

const TALLEST = '60vh';

function Help() {
  return (
    <p id="crop-help" className="text-sm text-muted-foreground">
      Drag the box to place it, drag a corner or pinch to resize. With the keyboard: arrows move,
      plus and minus resize, and arrows on a corner stretch it.
    </p>
  );
}

/** Keeps the crop tool's place while its picture is drawn, so nothing below it moves. */
export function CropToolPlaceholder({ image }: { image: Size }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="px-6 py-6">
        <div className="mx-auto grid place-items-center bg-muted" style={fit(image, TALLEST)}>
          <p role="status">Drawing the page…</p>
        </div>
      </div>
      <Help />
    </div>
  );
}

interface Props {
  src: string;
  image: Size;
  crop: Rect;
  ratios: Ratios;
  onChange: (crop: Rect) => void;
  /** Shows this picture in the box instead of dimming what is outside it, for placing it. */
  place?: { src: string; label: string };
  /** What the box is called to a screen reader. */
  label?: string;
}

export function CropTool({ src, image, crop, ratios, onChange, place, label }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number; corner: Corner | null }>());
  const stop = useRef<(() => void) | null>(null);
  // Events can arrive faster than React redraws, so each one builds on the last.
  const latest = useRef(crop);
  useEffect(() => {
    latest.current = crop;
  }, [crop]);
  useEffect(() => () => stop.current?.(), []);

  const change = (next: Rect) => {
    latest.current = next;
    onChange(next);
  };
  const shift = (corner: Corner | null, dx: number, dy: number) => {
    change(
      corner === null
        ? move(latest.current, dx, dy, image)
        : resize(latest.current, corner, dx, dy, image, ratios),
    );
  };

  const down = (event: PointerEvent, corner: Corner | null) => {
    event.preventDefault();
    event.stopPropagation();
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY, corner });
    if (stop.current !== null) return;

    // On the window, so that a finger may leave the picture without letting go of the box.
    const onMove = (next: globalThis.PointerEvent) => {
      const finger = fingers.current.get(next.pointerId);
      const shown = frame.current?.getBoundingClientRect();
      if (finger === undefined || shown === undefined || shown.width === 0) return;
      const toImage = image.width / shown.width;
      const [other] = [...fingers.current].filter(([id]) => id !== next.pointerId);
      if (other === undefined) {
        const dx = (next.clientX - finger.x) * toImage;
        const dy = (next.clientY - finger.y) * toImage;
        shift(finger.corner, dx, dy);
      } else {
        const [, still] = other;
        const before = Math.hypot(finger.x - still.x, finger.y - still.y);
        const after = Math.hypot(next.clientX - still.x, next.clientY - still.y);
        if (before > 0) change(scale(latest.current, after / before, image));
      }
      finger.x = next.clientX;
      finger.y = next.clientY;
    };
    const onUp = (next: globalThis.PointerEvent) => {
      fingers.current.delete(next.pointerId);
      if (fingers.current.size === 0) stop.current?.();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    stop.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      fingers.current.clear();
      stop.current = null;
    };
  };

  const step = Math.max(1, image.width / 100);
  const keys = (event: KeyboardEvent, corner: Corner | null) => {
    const arrow = ARROWS[event.key];
    const by = event.shiftKey ? step * 5 : step;
    if (arrow !== undefined) shift(corner, arrow[0] * by, arrow[1] * by);
    else if (event.key === '+' || event.key === '=') change(scale(latest.current, 1.05, image));
    else if (event.key === '-') change(scale(latest.current, 1 / 1.05, image));
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const percent = (value: number, of: number) => `${String((value / of) * 100)}%`;
  const box = {
    left: percent(crop.x, image.width),
    top: percent(crop.y, image.height),
    width: percent(crop.width, image.width),
    height: percent(crop.height, image.height),
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="px-6 py-6">
        <div
          ref={frame}
          className="relative mx-auto touch-none select-none"
          style={fit(image, TALLEST)}
          onPointerDown={(event) => {
            down(event, null);
          }}
        >
          <img
            src={src}
            alt={place === undefined ? 'Your picture' : 'Page preview'}
            draggable={false}
            className="block size-full"
          />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {place === undefined ? (
              <div className="absolute shadow-[0_0_0_200vmax_rgb(0_0_0/0.55)]" style={box} />
            ) : (
              <img
                src={place.src}
                alt=""
                draggable={false}
                className="absolute object-fill"
                style={box}
              />
            )}
          </div>
          <div
            role="group"
            tabIndex={0}
            aria-label={label ?? place?.label ?? 'Crop area'}
            aria-describedby="crop-help"
            data-testid="crop-box"
            data-crop={[crop.x, crop.y, crop.width, crop.height].map(Math.round).join(',')}
            className="focus-ring absolute cursor-move border-2 border-white outline-2 outline-black/60"
            style={box}
            onKeyDown={(event) => {
              keys(event, null);
            }}
          >
            {CORNERS.map(([corner, label, place]) => (
              <button
                key={corner}
                type="button"
                aria-label={`${label} handle`}
                className={`focus-ring absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center ${place}`}
                onPointerDown={(event) => {
                  down(event, corner);
                }}
                onKeyDown={(event) => {
                  keys(event, corner);
                }}
              >
                <span className="size-4 border-2 border-black bg-white" />
              </button>
            ))}
          </div>
        </div>
      </div>
      <Help />
    </div>
  );
}

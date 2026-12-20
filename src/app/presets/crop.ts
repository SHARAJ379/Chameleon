import type { Size } from '../../engine/image/raster.ts';
import type { Rect } from '../../engine/preset/types.ts';
import type { Preset } from '../../presets/types.ts';

/** Allowed width over height. Equal ends mean a fixed shape. */
export interface Ratios {
  min: number;
  max: number;
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

const SMALLEST = 16;

export function ratiosFor({ pixels }: Pick<Preset, 'pixels'>): Ratios {
  if (pixels === undefined) return { min: 0, max: Infinity };
  return {
    min: pixels.minWidth / pixels.maxHeight,
    max: pixels.maxWidth / pixels.minHeight,
  };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The largest centred crop of the starting shape. With no shape, the whole picture. */
export function startingCrop(image: Size, ratios: Ratios, preferred?: number): Rect {
  const own = image.width / image.height;
  const ratio = clamp(preferred ?? own, ratios.min, ratios.max);
  const width = Math.min(image.width, image.height * ratio);
  const height = width / ratio;
  return { x: (image.width - width) / 2, y: (image.height - height) / 2, width, height };
}

export function move(rect: Rect, dx: number, dy: number, image: Size): Rect {
  return {
    ...rect,
    x: clamp(rect.x + dx, 0, image.width - rect.width),
    y: clamp(rect.y + dy, 0, image.height - rect.height),
  };
}

/** Grows or shrinks around the middle, keeping the shape. For pinching and the + and - keys. */
export function scale(rect: Rect, factor: number, image: Size): Rect {
  const most = Math.min(image.width / rect.width, image.height / rect.height);
  const least = Math.min(1, SMALLEST / Math.min(rect.width, rect.height));
  const by = clamp(factor, least, most);
  const width = rect.width * by;
  const height = rect.height * by;
  const centred = {
    width,
    height,
    x: rect.x + (rect.width - width) / 2,
    y: rect.y + (rect.height - height) / 2,
  };
  return move(centred, 0, 0, image);
}

/** Drags one corner while the opposite one stays put. */
export function resize(
  rect: Rect,
  corner: Corner,
  dx: number,
  dy: number,
  image: Size,
  ratios: Ratios,
): Rect {
  const west = corner.endsWith('w');
  const north = corner.startsWith('n');
  const anchorX = west ? rect.x + rect.width : rect.x;
  const anchorY = north ? rect.y + rect.height : rect.y;
  const roomX = west ? anchorX : image.width - anchorX;
  const roomY = north ? anchorY : image.height - anchorY;

  let width = clamp(rect.width + (west ? -dx : dx), Math.min(SMALLEST, roomX), roomX);
  let height = clamp(rect.height + (north ? -dy : dy), Math.min(SMALLEST, roomY), roomY);
  if (ratios.min === ratios.max) {
    // A fixed shape follows whichever way the finger moved further.
    const sideways = Math.abs(dx) >= Math.abs(dy) * ratios.min;
    width = Math.min(sideways ? width : height * ratios.min, roomX, roomY * ratios.min);
    height = width / ratios.min;
  } else {
    width = Math.min(width, height * ratios.max);
    height = ratios.min === 0 ? height : Math.min(height, width / ratios.min);
  }
  return {
    x: west ? anchorX - width : anchorX,
    y: north ? anchorY - height : anchorY,
    width,
    height,
  };
}

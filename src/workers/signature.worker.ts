import { cleanSignature, onWhite, type Pixels } from '@/engine/signature.ts';

export type SignatureRequest =
  | { op: 'clean'; image: Blob }
  /** A transparent signature, as a PNG, placed on white at a shape. */
  | { op: 'white'; image: Blob; aspect: number };

export type SignatureReply =
  | { ok: true; png: Blob; width: number; height: number }
  | {
      ok: false;
      message: string;
      /** Whether the same picture could work next time. */ again?: boolean;
    };

/** The first is sent as soon as a job arrives, before any work. */
export type SignatureMessage = { received: true } | SignatureReply;

/** Big phone photos are brought down first: a signature doesn't need 12 megapixels. */
const LONGEST = 1600;

async function pixelsOf(image: Blob): Promise<Pixels> {
  const bitmap = await createImageBitmap(image);
  const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) throw new Error('No canvas');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const { data } = context.getImageData(0, 0, width, height);
  return { data, width, height };
}

async function png({ data, width, height }: Pixels): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('No canvas');
  context.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

self.addEventListener('message', ({ data }: MessageEvent<SignatureRequest>) => {
  self.postMessage({ received: true } satisfies SignatureMessage);
  void (async (): Promise<SignatureReply> => {
    try {
      const pixels = await pixelsOf(data.image);
      const cleaned = data.op === 'clean' ? cleanSignature(pixels) : pixels;
      if (cleaned === null) {
        return {
          ok: false,
          message:
            'No ink found. Use dark ink on plain white paper, in good light, and fill the picture with the signature.',
        };
      }
      const result = data.op === 'white' ? onWhite(cleaned, data.aspect) : cleaned;
      return { ok: true, png: await png(result), width: result.width, height: result.height };
    } catch {
      return {
        ok: false,
        message: 'That picture could not be read. Try a JPG or PNG.',
      };
    }
  })().then((reply) => {
    self.postMessage(reply);
  });
});

import { Eraser, ImageUp, Pencil, Type } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '@/ui/primitives/button.tsx';
import { Problem } from '../problem.tsx';
import { askSignature, prepareSignature } from './signature-worker.ts';

export interface Signature {
  png: Blob;
  url: string;
  width: number;
  height: number;
}

type Way = 'draw' | 'type' | 'upload';

const WAYS: readonly [Way, string, typeof Pencil][] = [
  ['draw', 'Draw', Pencil],
  ['type', 'Type', Type],
  ['upload', 'Upload', ImageUp],
];

/** Typed signatures use fonts already on the device, so nothing is downloaded. */
const STYLES: readonly [string, string][] = [
  ['Script', "'Segoe Script','Snell Roundhand','Brush Script MT','Apple Chancery',cursive"],
  ['Casual', "'Bradley Hand','Segoe Print','Comic Sans MS','Chalkboard SE',cursive"],
  ['Classic', "'Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif"],
];

const W = 900;
const H = 300;

const CHECKERS =
  'bg-[length:16px_16px] bg-[linear-gradient(45deg,#0001_25%,transparent_25%,transparent_75%,#0001_75%),linear-gradient(45deg,#0001_25%,transparent_25%,transparent_75%,#0001_75%)] bg-[position:0_0,8px_8px]';

export function SignatureMaker({
  signature,
  onChange,
}: {
  signature: Signature | null;
  onChange: (next: Signature | null) => void;
}) {
  const [way, setWay] = useState<Way>('draw');
  /** With the picture, if trying it again could work. */
  const [problem, setProblem] = useState<{ message: string; again: Blob | null } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(prepareSignature, []);

  const use = async (image: Blob) => {
    setBusy(true);
    setProblem(null);
    const reply = await askSignature({ op: 'clean', image });
    setBusy(false);
    if (reply.ok) {
      onChange({
        png: reply.png,
        url: URL.createObjectURL(reply.png),
        width: reply.width,
        height: reply.height,
      });
    } else setProblem({ message: reply.message, again: reply.again === true ? image : null });
  };

  const again = problem?.again;
  const retry = again ? () => void use(again) : undefined;

  // The picture's address is released when it is replaced or the page is left.
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current !== null && last.current !== signature?.url) URL.revokeObjectURL(last.current);
    last.current = signature?.url ?? null;
  }, [signature]);
  useEffect(
    () => () => {
      if (last.current !== null) URL.revokeObjectURL(last.current);
    },
    [],
  );

  return (
    <section aria-label="Signature maker" className="flex flex-col gap-4">
      <h2 className="font-display text-2xl font-bold">Your signature</h2>
      <div role="group" aria-label="How to make it" className="flex flex-wrap gap-2">
        {WAYS.map(([value, label, Icon]) => (
          <Button
            key={value}
            variant={way === value ? 'default' : 'ghost'}
            aria-pressed={way === value}
            onClick={() => {
              setWay(value);
              setProblem(null);
            }}
          >
            <Icon aria-hidden="true" /> {label}
          </Button>
        ))}
      </div>
      {way === 'draw' && <Draw busy={busy} onDone={(blob) => void use(blob)} />}
      {way === 'type' && <Typed busy={busy} onDone={(blob) => void use(blob)} />}
      {way === 'upload' && <Upload busy={busy} onDone={(blob) => void use(blob)} />}
      {problem !== null && <Problem message={problem.message} onRetry={retry} />}
      {signature !== null && (
        <div className="flex flex-col gap-2">
          <p role="status" className="font-semibold">
            Your signature is ready. The background is clear.
          </p>
          {/* Sized from the shape, 28px being the edge and padding, so it's right before the picture loads. */}
          <div
            className={`leaf-sm border-2 border-border p-3 ${CHECKERS}`}
            style={{
              width: `min(100%, ${String(signature.width)}px + 28px, 8rem * ${String(signature.width / signature.height)} + 28px)`,
            }}
          >
            <img
              src={signature.url}
              alt="Your signature, with a clear background"
              data-testid="signature-preview"
              className="block w-full"
              style={{ aspectRatio: signature.width / signature.height }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

function Draw({ busy, onDone }: { busy: boolean; onDone: (blob: Blob) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [inked, setInked] = useState(false);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * W,
      y: ((event.clientY - box.top) / box.height) * H,
    };
  };
  const line = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.strokeStyle = '#000';
    context.lineWidth = 5;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
  };
  const clear = () => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, W, H);
    setInked(false);
  };
  useEffect(clear, []);

  return (
    <div className="flex flex-col gap-3">
      <canvas
        ref={canvas}
        width={W}
        height={H}
        role="img"
        aria-label="Signature pad. Draw with a finger, a pen or a mouse."
        data-testid="signature-pad"
        className="leaf-sm focus-ring w-full max-w-2xl touch-none border-2 border-border bg-white"
        onPointerDown={(event) => {
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // Without capture, a stroke that leaves the pad simply stops.
          }
          const at = point(event);
          last.current = at;
          line(at, at);
          setInked(true);
        }}
        onPointerMove={(event) => {
          if (last.current === null) return;
          const at = point(event);
          line(last.current, at);
          last.current = at;
        }}
        onPointerUp={() => {
          last.current = null;
        }}
        onPointerCancel={() => {
          last.current = null;
        }}
      />
      <p className="text-sm text-muted-foreground">
        Sign inside the box. Prefer the keyboard? Use Type or Upload instead.
      </p>
      <div className="flex gap-3">
        <Button
          disabled={!inked || busy}
          onClick={() => {
            canvas.current?.toBlob((blob) => {
              if (blob) onDone(blob);
            }, 'image/png');
          }}
        >
          Use this signature
        </Button>
        <Button variant="ghost" onClick={clear}>
          <Eraser aria-hidden="true" /> Clear
        </Button>
      </div>
    </div>
  );
}

function Typed({ busy, onDone }: { busy: boolean; onDone: (blob: Blob) => void }) {
  const [text, setText] = useState('');
  const [style, setStyle] = useState(0);
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, W, H);
    context.fillStyle = '#000';
    context.textBaseline = 'middle';
    context.textAlign = 'center';
    const family = STYLES[style]?.[1] ?? 'cursive';
    let size = 150;
    do {
      context.font = `italic ${String(size)}px ${family}`;
      size -= 6;
    } while (context.measureText(text).width > W - 60 && size > 20);
    context.fillText(text, W / 2, H / 2);
    canvas.toBlob((blob) => {
      if (blob) onDone(blob);
    }, 'image/png');
  };
  return (
    <div className="flex flex-col gap-3">
      <label className="flex max-w-md flex-col gap-1 font-semibold">
        Your name
        <input
          className="field"
          value={text}
          maxLength={40}
          autoComplete="off"
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </label>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="mb-1 font-semibold">Style</legend>
        {STYLES.map(([name, family], index) => (
          <label key={name} className="flex items-center gap-2">
            <input
              type="radio"
              name="signature-style"
              className="focus-ring size-6 accent-skin-ink"
              checked={style === index}
              onChange={() => {
                setStyle(index);
              }}
            />
            <span style={{ fontFamily: family, fontStyle: 'italic', fontSize: '1.4rem' }}>
              {text.trim() === '' ? name : text}
            </span>
          </label>
        ))}
      </fieldset>
      <Button className="self-start" disabled={text.trim() === '' || busy} onClick={make}>
        Use this signature
      </Button>
    </div>
  );
}

function Upload({ busy, onDone }: { busy: boolean; onDone: (blob: Blob) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex max-w-md flex-col gap-1 font-semibold">
        A photo or scan of your signature
        <input
          type="file"
          accept="image/*"
          className="field"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onDone(file);
          }}
        />
      </label>
      <p className="text-sm text-muted-foreground">
        Sign with dark ink on plain white paper, in good light. The paper and shadows are removed on
        your device.
      </p>
    </div>
  );
}

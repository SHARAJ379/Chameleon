import { FileImage, FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import { ACCEPT } from '@/engine/registry.ts';
import { canSaveWebp, NO_WEBP } from '@/engine/support.ts';
import { SKINS, useAppearance } from '@/ui/appearance.ts';
import { Mascot, MOUTH, VIEW_BOX } from '@/ui/mascot/mascot.tsx';
import { Button } from '@/ui/primitives/button.tsx';
import { LIMITS, useConverter } from './store.ts';

interface Point {
  x: number;
  y: number;
}

interface Catch {
  from: Point;
  to: Point;
  key: number;
}

/** The hero: a big place to drop files, where the chameleon catches them. */
export function DropPanel() {
  const skin = useAppearance((state) => state.skin);
  const setSkin = useAppearance((state) => state.setSkin);
  const addFiles = useConverter((state) => state.addFiles);
  const busy = useConverter((state) => state.busy);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [caught, setCaught] = useState<Catch | null>(null);

  // A file dropped beside the panel would otherwise open in the tab, losing the work there.
  useEffect(() => {
    const onDrag = (event: DragEvent) => {
      if (hasFiles(event.dataTransfer)) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event.dataTransfer) || event.defaultPrevented) return;
      event.preventDefault();
      addFiles(event.dataTransfer?.files ?? []);
    };
    window.addEventListener('dragover', onDrag);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDrag);
      window.removeEventListener('drop', onDrop);
    };
  }, [addFiles]);

  const onDrop = (event: ReactDragEvent<HTMLElement>) => {
    setOver(false);
    if (!hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    const panel = event.currentTarget;
    const mouth = mouthOf(panel);
    if (mouth !== null && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const box = panel.getBoundingClientRect();
      setCaught({
        from: mouth,
        to: { x: event.clientX - box.left, y: event.clientY - box.top },
        key: event.timeStamp,
      });
    }
    addFiles(event.dataTransfer.files);
  };

  return (
    <section
      aria-labelledby="drop-heading"
      data-over={over}
      className="drop-panel leaf-lg relative overflow-hidden bg-primary text-on-skin lg:min-h-[30rem]"
      onDragOver={(event) => {
        if (!hasFiles(event.dataTransfer)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={onDrop}
    >
      <div className="relative z-1 p-7 pb-0 sm:p-12 sm:pb-0 lg:max-w-148 lg:p-16">
        <h2 id="drop-heading" className="text-4xl leading-none sm:text-6xl">
          {over ? 'Let go. It’s hungry.' : 'Drop pictures here.'}
        </h2>
        <Button
          variant="ink"
          size="lg"
          className="mt-6"
          onClick={() => {
            input.current?.click();
          }}
        >
          <FolderOpen aria-hidden="true" /> Choose files
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          data-testid="file-input"
          onChange={(event) => {
            addFiles(event.target.files ?? []);
            // Lets the same file be chosen again.
            event.target.value = '';
          }}
        />
        <p className="mt-4 max-w-[40ch] leading-snug">
          JPG, PNG, WebP, AVIF, GIF, BMP and HEIC, up to {LIMITS.bytes / 1e6} MB and{' '}
          {LIMITS.pixels / 1e6} million pixels each.
        </p>
        <fieldset disabled={busy} className="mt-7">
          <legend className="font-semibold">Convert to</legend>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:flex">
            {SKINS.map(({ id, label }) => (
              <label key={id} className="format-chip">
                <input
                  type="radio"
                  name="format"
                  className="sr-only"
                  disabled={id === 'webp' && !canSaveWebp()}
                  checked={skin === id}
                  onChange={() => {
                    setSkin(id);
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          {!canSaveWebp() && <p className="mt-3 font-semibold">{NO_WEBP}</p>}
        </fieldset>
      </div>
      <Mascot
        longBranch
        className="camouflage ml-[1%] w-[102%] overflow-visible sm:ml-[18%] sm:w-[78%] lg:absolute lg:right-[3%] lg:bottom-0 lg:m-0 lg:w-[48%] xl:right-[6%] xl:w-[52%]"
      />
      {caught !== null && (
        <Tongue
          key={caught.key}
          from={caught.from}
          to={caught.to}
          onDone={() => {
            setCaught(null);
          }}
        />
      )}
    </section>
  );
}

/** Shoots from the mouth to where the file landed, and pulls it in. */
function Tongue({ from, to, onDone }: { from: Point; to: Point; onDone: () => void }) {
  const line = useRef<SVGLineElement>(null);
  const prey = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const dash = `${String(length)} ${String(length)}`;
    const timing = { duration: 620, easing: 'ease-in-out', fill: 'forwards' } as const;
    const tongue = line.current?.animate(
      [
        { strokeDasharray: dash, strokeDashoffset: length },
        { strokeDasharray: dash, strokeDashoffset: 0, offset: 0.4 },
        { strokeDasharray: dash, strokeDashoffset: length },
      ],
      timing,
    );
    const at = ({ x, y }: Point, scale: number) =>
      `translate(${String(x - 20)}px, ${String(y - 20)}px) scale(${String(scale)})`;
    const flight = prey.current?.animate(
      [
        { transform: at(to, 1) },
        { transform: at(to, 1), offset: 0.4 },
        { transform: at(from, 0.2) },
      ],
      timing,
    );
    // Cancelling rejects this, which is fine: nothing is left to clean up.
    flight?.finished.then(onDone, () => undefined);
    return () => {
      tongue?.cancel();
      flight?.cancel();
    };
    // Each catch mounts its own tongue, so this runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-2">
      <svg className="size-full">
        <line ref={line} x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="tongue" />
      </svg>
      <div ref={prey} className="absolute top-0 left-0">
        <FileImage className="size-10" />
      </div>
    </div>
  );
}

/** Where the mouth is on screen, relative to the panel. */
function mouthOf(panel: HTMLElement): Point | null {
  const drawing = panel.querySelector<SVGSVGElement>(`svg[viewBox="${VIEW_BOX}"]`);
  const matrix = drawing?.getScreenCTM();
  if (!matrix) return null;
  const point = new DOMPoint(MOUTH.x, MOUTH.y).matrixTransform(matrix);
  const box = panel.getBoundingClientRect();
  return { x: point.x - box.left, y: point.y - box.top };
}

function hasFiles(data: DataTransfer | null): boolean {
  return data?.types.includes('Files') ?? false;
}

import { FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ACCEPT } from '@/engine/registry.ts';
import { canSaveWebp, NO_WEBP } from '@/engine/support.ts';
import { SKINS, useAppearance } from '@/ui/appearance.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { catchFile, fileGone, watchFile } from './pip-stage.tsx';
import { useRipple } from './scales.tsx';
import { LIMITS, useConverter } from './store.ts';

/** The hero: a big place to drop files. Pip sits on top of it and catches them. */
export function DropPanel() {
  const skin = useAppearance((state) => state.skin);
  const worn = useAppearance((state) => state.worn);
  const setSkin = useAppearance((state) => state.setSkin);
  const addFiles = useConverter((state) => state.addFiles);
  const busy = useConverter((state) => state.busy);
  const panel = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [scales, ripple] = useRipple();

  // Files can be dropped anywhere on the page. Beside the panel they would otherwise open in the
  // tab, losing the work there.
  useEffect(() => {
    let watching: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(watching);
      watching = undefined;
      setOver(false);
    };
    const leave = () => {
      if (watching === undefined) return;
      stop();
      fileGone();
    };
    const onDrag = (event: DragEvent) => {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      setOver(event.target instanceof Node && panel.current?.contains(event.target) === true);
      watchFile(at(event), [...(event.dataTransfer?.items ?? [])][0]?.type);
      // These events keep coming while a file is held, even if it's still. No more means it's gone.
      clearTimeout(watching);
      watching = setTimeout(leave, 1500);
    };
    const onLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) leave();
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      stop();
      const files = [...(event.dataTransfer?.files ?? [])];
      addFiles(files);
      catchFile(at(event), files[0]?.type);
    };
    window.addEventListener('dragover', onDrag);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      clearTimeout(watching);
      window.removeEventListener('dragover', onDrag);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [addFiles]);

  return (
    <section
      ref={panel}
      aria-labelledby="drop-heading"
      data-over={over}
      data-skin={worn ?? undefined}
      className="drop-panel leaf-lg relative bg-primary text-on-skin"
      onPointerMove={ripple}
      onPointerUp={ripple}
    >
      <span ref={scales} className="scales" aria-hidden="true" />
      <div className="relative grid gap-x-12 p-7 sm:p-12 lg:grid-cols-[1fr_auto] lg:items-end lg:p-16">
        <div>
          <h2 id="drop-heading" className="text-4xl leading-none sm:text-6xl">
            {over ? 'Let go. It’s hungry.' : 'Drop pictures here.'}
          </h2>
          <Button
            ref={button}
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
              const files = [...(event.target.files ?? [])];
              addFiles(files);
              // There was nothing to follow, so the file comes from the button it was picked with.
              const box = button.current?.getBoundingClientRect();
              if (files.length > 0 && box !== undefined) {
                const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
                catchFile(middle, files[0]?.type);
              }
              // Lets the same file be chosen again.
              event.target.value = '';
            }}
          />
          <p className="mt-4 max-w-[40ch] leading-snug">
            JPG, PNG, WebP, AVIF, GIF, BMP and HEIC, up to {LIMITS.bytes / 1e6}&nbsp;MB and{' '}
            {LIMITS.pixels / 1e6}&nbsp;million&nbsp;pixels each.
          </p>
        </div>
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
    </section>
  );
}

const at = ({ clientX, clientY }: DragEvent) => ({ x: clientX, y: clientY });

function hasFiles(data: DataTransfer | null): boolean {
  return data?.types.includes('Files') ?? false;
}

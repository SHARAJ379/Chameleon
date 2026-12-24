import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Size } from '@/engine/image/raster.ts';
import type { Opened, Rect } from '@/engine/preset/types.ts';
import { ACCEPT } from '@/engine/registry.ts';
import { startRun } from '../activity.ts';
import { remedyFor } from '../converter/retry.ts';
import { LIMITS } from '../converter/store.ts';
import { Drop } from '../pdf/drop.tsx';
import { Problem } from '../problem.tsx';
import { Warnings, useUrl } from './common.tsx';
import { CropTool } from './crop-tool.tsx';
import { startingCrop, type Ratios } from './crop.ts';
import { ask, preparePresets } from './runner.ts';

interface Picture {
  file: File;
  opened: Opened;
}

interface Props {
  ratios: Ratios;
  preferred?: number | undefined;
  /** Shown under the crop tool once there is a picture. */
  children: (file: File, crop: Rect, image: Size) => ReactNode;
}

/** Takes one picture and lets the crop be placed on it. */
export function PictureInput({ ratios, preferred, children }: Props) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [crop, setCrop] = useState<Rect | null>(null);
  /** With the file, if opening it again could work. */
  const [error, setError] = useState<{ message: string; again: File | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const newest = useRef(0);
  const preview = useUrl(picture?.opened.preview ?? null);

  useEffect(() => {
    // A failed load is reported by the job that needs it.
    void preparePresets().then(
      () => {
        setReady(true);
      },
      () => undefined,
    );
  }, []);

  const open = async (files: Iterable<File>) => {
    const [file] = files;
    if (file === undefined) return;
    const turn = ++newest.current;
    setPicture(null);
    setError(null);
    setBusy(true);
    const end = startRun();
    const result = await ask('opened', (modules) => ({
      type: 'preset-open',
      input: file,
      modules,
      limits: LIMITS,
    }));
    end();
    if (turn !== newest.current) return;
    setBusy(false);
    if (!result.ok) {
      setError({
        message: result.message,
        again: remedyFor(result.code) === 'again' ? file : null,
      });
      return;
    }
    setCrop(startingCrop(result, ratios, preferred));
    setPicture({ file, opened: result });
  };

  const again = error?.again;
  const retry = again ? () => void open([again]) : undefined;

  return (
    <>
      {ready && <span hidden data-testid="tools-ready" />}
      <Drop
        title="Drop a picture here."
        note={`JPG, PNG, HEIC and more, up to ${String(LIMITS.bytes / 1e6)} MB.`}
        accept={ACCEPT}
        multiple={false}
        onFiles={(files) => void open(files)}
      />
      {busy && <p role="status">Opening your picture…</p>}
      {error !== null && <Problem message={error.message} onRetry={retry} />}
      {picture !== null && crop !== null && preview !== null && (
        <div key={preview} className="flex flex-col gap-4">
          <Warnings warnings={picture.opened.warnings} />
          <CropTool
            src={preview}
            image={picture.opened}
            crop={crop}
            ratios={ratios}
            onChange={setCrop}
          />
          {children(picture.file, crop, picture.opened)}
        </div>
      )}
    </>
  );
}

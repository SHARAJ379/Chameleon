import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { Size } from '@/engine/image/raster.ts';
import type { MakeResult, Rect } from '@/engine/preset/types.ts';
import { PRESETS } from '@/presets/index.ts';
import { differsInSize, outsidePixels } from '@/presets/validate.ts';
import type { Preset } from '@/presets/types.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { startRun } from '../activity.ts';
import { remedyFor } from '../converter/retry.ts';
import { LIMITS } from '../converter/store.ts';
import { NotFoundPage } from '../not-found-page.tsx';
import { ToolPage } from '../pdf/tool-page.tsx';
import { unbroken } from '../units.ts';
import { CycleNote, ReportLink, Result, Verified, Warnings } from './common.tsx';
import { ratiosFor } from './crop.ts';
import { FileFlow } from './file-flow.tsx';
import { PictureInput } from './picture-input.tsx';
import { ask } from './runner.ts';

export function PresetPage() {
  const { id } = useParams();
  const preset = PRESETS.find((each) => each.id === id);
  if (preset === undefined) return <NotFoundPage />;

  return (
    // Keyed, so that nothing from one preset is left behind on the next.
    <ToolPage key={preset.id} title={preset.name} intro={describe(preset)}>
      <div className="flex flex-col gap-3">
        <Link to="/presets" className="focus-ring self-start underline">
          All presets
        </Link>
        <CycleNote />
        <Verified source={preset.source} lastVerified={preset.lastVerified} />
        {preset.notes.map((note) => (
          <p key={note} className="text-sm">
            {unbroken(note)}
          </p>
        ))}
        <ReportLink name={preset.name} url={preset.source.url} />
      </div>
      {preset.formats.includes('pdf') ? (
        <FileFlow preset={preset} />
      ) : (
        <PictureInput ratios={ratiosFor(preset)} preferred={preset.cropRatio}>
          {(file, crop) => <Make preset={preset} file={file} crop={crop} />}
        </PictureInput>
      )}
    </ToolPage>
  );
}

function describe({ formats, formatUnstated, pixels, sizeKB }: Preset): string {
  const names = formats.map((format) => format.toUpperCase()).join(', ');
  const parts = [formatUnstated ? `Saved as ${names}` : names];
  if (pixels !== undefined) {
    const side = (min: number, max: number) =>
      min === max ? String(min) : `${String(min)}–${String(max)}`;
    const note = pixels.rule === 'preferred' ? ' (preferred)' : '';
    parts.push(
      `${side(pixels.minWidth, pixels.maxWidth)}×${side(pixels.minHeight, pixels.maxHeight)} pixels${note}`,
    );
  }
  if (sizeKB?.min !== undefined && sizeKB.max !== undefined) {
    parts.push(`${String(sizeKB.min)}–${String(sizeKB.max)} KB`);
  } else if (sizeKB?.max !== undefined) parts.push(`at most ${String(sizeKB.max)} KB`);
  return unbroken(`${parts.join(', ')}.`);
}

export function Make({ preset, file, crop }: { preset: Preset; file: File; crop: Rect }) {
  // A result belongs to the crop it was made from, so moving the box clears it.
  const [made, setMade] = useState<{ crop: Rect; result: MakeResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const result = made?.crop === crop ? made.result : null;

  const make = async (size: Size | null) => {
    setBusy(true);
    setMade(null);
    const end = startRun();
    const next = await ask('made', (modules) => ({
      type: 'preset-make',
      input: file,
      preset,
      choice: { crop, size },
      modules,
      limits: LIMITS,
    }));
    end();
    setMade({ crop, result: next });
    setBusy(false);
  };

  const offer = result?.ok === false ? result.suggestion : undefined;
  const offRule = result?.ok === true && differsInSize(result.checks);
  const preferred = preset.pixels?.rule === 'preferred';
  return (
    <>
      <Button className="self-start" disabled={busy} onClick={() => void make(null)}>
        {busy ? 'Making…' : 'Make the file'}
      </Button>
      {result?.ok === false && (
        <div role="alert" className="flex flex-col gap-3">
          <p className="font-semibold">{unbroken(result.message)}</p>
          {remedyFor(result.code) === 'again' && (
            <Button className="self-start" onClick={() => void make(null)}>
              Try again
            </Button>
          )}
          {offer !== undefined && (
            <Offer
              key={`${String(offer.width)}x${String(offer.height)}`}
              size={offer}
              changesRule={outsidePixels(preset, offer)}
              preset={preset}
              onUse={() => void make(offer)}
            />
          )}
        </div>
      )}
      {offRule && <Warnings warnings={[preferred ? OFF_PREFERRED : OFF_RULE]} />}
      {result?.ok === true && <Result made={result} checkYourself={preset.checkYourself} />}
    </>
  );
}

const OFF_RULE =
  'These are not the pixel dimensions this preset asks for. The portal may reject the file.';
const OFF_PREFERRED =
  'These are not the preferred pixel dimensions. Check that your portal accepts them.';

/**
 * Other dimensions that could reach the file size. Preferred dimensions can be left with one press,
 * and it says why. Leaving required ones takes a tick first.
 */
function Offer({
  preset,
  size,
  changesRule,
  onUse,
}: {
  preset: Preset;
  size: Size;
  changesRule: boolean;
  onUse: () => void;
}) {
  const [agreed, setAgreed] = useState(false);
  const { pixels, sizeKB } = preset;
  const preferred = changesRule && pixels?.rule === 'preferred' ? pixels : null;
  const strict = changesRule && preferred === null;
  return (
    <>
      {preferred !== null && (
        <p className="text-sm">
          {unbroken(
            size.width > preferred.maxWidth
              ? `${String(preferred.minWidth)}×${String(preferred.minHeight)} pixels is preferred, not required, and too small to make a ${String(sizeKB?.min)} KB JPG, so here is the smallest larger size of the same shape that can.`
              : `${String(preferred.minWidth)}×${String(preferred.minHeight)} pixels is preferred, not required, and too large to fit in ${String(sizeKB?.max)} KB here, so here is a smaller size that can.`,
          )}
        </p>
      )}
      {strict && (
        <>
          <Warnings
            warnings={[
              'Using larger or smaller pixels changes the dimensions this preset asks for. The portal may reject the file.',
            ]}
          />
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              className="check focus-ring"
              checked={agreed}
              onChange={(event) => {
                setAgreed(event.target.checked);
              }}
            />
            I understand, and want to change the dimensions.
          </label>
        </>
      )}
      <Button
        className="self-start"
        variant={strict ? 'ghost' : 'default'}
        disabled={strict && !agreed}
        onClick={onUse}
      >
        Use {size.width}×{size.height} pixels instead
      </Button>
    </>
  );
}

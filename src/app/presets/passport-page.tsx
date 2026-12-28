import { useState } from 'react';
import { Link } from 'react-router';
import { arrange, PAPERS, type Paper } from '@/engine/preset/sheet.ts';
import type { MakeResult, Rect } from '@/engine/preset/types.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { startRun } from '../activity.ts';
import { remedyFor } from '../converter/retry.ts';
import { LIMITS } from '../converter/store.ts';
import { ToolPage } from '../pdf/tool-page.tsx';
import { Problem } from '../problem.tsx';
import { SaveLink } from '../save-link.tsx';
import { unbroken } from '../units.ts';
import { CycleNote, ReportLink, Verified, Warnings, useUrl } from './common.tsx';
import { PictureInput } from './picture-input.tsx';
import SIZES from './print-sizes.json';
import { ask } from './runner.ts';

export function PassportPage() {
  const [sizeId, setSizeId] = useState(SIZES[0]?.id);
  const [paper, setPaper] = useState<Paper>('4x6');
  const size = SIZES.find((each) => each.id === sizeId) ?? SIZES[0];
  if (size === undefined) return null;
  const { widthMm, heightMm } = size;
  const count = arrange({ paper, widthMm, heightMm }).places.length;
  const ratio = widthMm / heightMm;

  return (
    <ToolPage
      title="Passport photo sheet"
      intro="Crop one photo and get a sheet of copies to print at 100% size."
    >
      <CycleNote />
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 font-semibold">
          Photo size
          <select
            className="field"
            value={size.id}
            onChange={(event) => {
              setSizeId(event.target.value);
            }}
          >
            {SIZES.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}, {each.widthMm} × {each.heightMm} mm
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Paper
          <select
            className="field"
            value={paper}
            onChange={(event) => {
              setPaper(event.target.value === 'a4' ? 'a4' : '4x6');
            }}
          >
            {Object.entries(PAPERS).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-col gap-2">
        <p>
          {count} photos per sheet. {unbroken(size.head)} The sheet layout is Chameleon’s own, not
          an official rule.
        </p>
        <Verified source={size.source} lastVerified={size.lastVerified} />
        <ReportLink name={size.name} url={size.source.url} />
        <p className="text-sm">
          For an Indian passport upload, use the{' '}
          <Link className="focus-ring underline" to="/presets/passport-india-photo">
            630×810&nbsp;pixel preset
          </Link>
          . A printed Indian size is left out until there is a current official source for it.
        </p>
      </div>
      <PictureInput key={size.id} ratios={{ min: ratio, max: ratio }}>
        {(file, crop) => <Sheet file={file} crop={crop} layout={{ paper, widthMm, heightMm }} />}
      </PictureInput>
    </ToolPage>
  );
}

function Sheet({
  file,
  crop,
  layout,
}: {
  file: File;
  crop: Rect;
  layout: { paper: Paper; widthMm: number; heightMm: number };
}) {
  const [made, setMade] = useState<{ key: string; result: MakeResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify([crop, layout]);
  const result = made?.key === key ? made.result : null;
  const url = useUrl(result?.ok === true ? result.blob : null);

  const make = async () => {
    setBusy(true);
    const end = startRun();
    const next = await ask('made', (modules) => ({
      type: 'sheet',
      input: file,
      crop,
      layout,
      modules,
      limits: LIMITS,
    }));
    end();
    setMade({ key, result: next });
    setBusy(false);
  };

  return (
    <>
      <Button className="self-start" disabled={busy} onClick={() => void make()}>
        {busy ? 'Making…' : 'Make the sheet'}
      </Button>
      {result?.ok === false && (
        <Problem
          message={result.message}
          onRetry={remedyFor(result.code) === 'again' ? () => void make() : undefined}
        />
      )}
      {result?.ok === true && url !== null && (
        <section aria-label="Result" className="flex flex-col items-start gap-3">
          <Warnings warnings={result.warnings} />
          <img src={url} alt="The photo sheet" className="max-h-96 max-w-full border" />
          <SaveLink url={url} blob={result.blob} name={result.name} label="Download" />
        </section>
      )}
    </>
  );
}

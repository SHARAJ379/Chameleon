import { useState } from 'react';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

export function CompressPage() {
  const job = useJob();
  const [mode, setMode] = useState<'light' | 'strong'>('light');
  const [limit, setLimit] = useState<number | null>(null);

  return (
    <SinglePdfTool title="Compress a PDF" intro="Make a PDF smaller." job={job}>
      {(file, ready) => (
        <>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 font-display text-xl font-bold">How</legend>
            {(
              [
                [
                  'light',
                  'Light',
                  'Shrinks the pictures. Text, links and search stay as they are.',
                ],
                ['strong', 'Strong', 'Redraws every page as a picture. Usually much smaller.'],
              ] as const
            ).map(([value, label, hint]) => (
              <label key={value} className="flex gap-3">
                <input
                  type="radio"
                  name="mode"
                  className="focus-ring mt-0.5 size-6 accent-skin-ink"
                  checked={mode === value}
                  onChange={() => {
                    job.reset();
                    setMode(value);
                  }}
                />
                <span>
                  <b>{label}.</b> {hint}
                </span>
              </label>
            ))}
            {mode === 'strong' && (
              <p className="leaf-sm border-2 border-foreground p-3 font-semibold">
                Warning: after Strong, text can no longer be selected or searched, and links and
                forms stop working.
              </p>
            )}
          </fieldset>
          <label className="flex max-w-xs flex-col gap-1 font-semibold">
            Largest size in KB (optional)
            <input
              type="number"
              min={1}
              inputMode="numeric"
              className="field"
              value={limit ?? ''}
              onChange={(event) => {
                job.reset();
                const value = event.target.valueAsNumber;
                setLimit(Number.isFinite(value) && value >= 1 ? Math.round(value) : null);
              }}
            />
          </label>
          <RunBar
            job={job}
            label="Compress"
            disabled={!ready}
            onRun={() =>
              void job.start({
                kind: 'compress',
                source: source(file),
                mode,
                targetBytes: limit === null ? null : limit * 1000,
              })
            }
          />
        </>
      )}
    </SinglePdfTool>
  );
}

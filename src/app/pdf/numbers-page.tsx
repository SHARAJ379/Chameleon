import { useState } from 'react';
import type { Corner, EditJob } from '@/engine/pdf/types.ts';
import { MetadataChoice } from './metadata-choice.tsx';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

type Format = Extract<EditJob, { kind: 'numbers' }>['format'];

const POSITIONS: readonly [Corner, string][] = [
  ['top-left', 'Top left'],
  ['top-center', 'Top center'],
  ['top-right', 'Top right'],
  ['bottom-left', 'Bottom left'],
  ['bottom-center', 'Bottom center'],
  ['bottom-right', 'Bottom right'],
];

const FORMATS: readonly [Format, string][] = [
  ['n', '1, 2, 3'],
  ['n-of-total', '1 / 10'],
  ['page-n', 'Page 1'],
  ['page-n-of-total', 'Page 1 of 10'],
];

export function NumbersPage() {
  const job = useJob();
  const [position, setPosition] = useState<Corner>('bottom-center');
  const [format, setFormat] = useState<Format>('n');
  const [start, setStart] = useState(1);
  const [range, setRange] = useState('');
  const [size, setSize] = useState(12);
  const [keepMetadata, setKeepMetadata] = useState(false);
  const changed = <T,>(set: (value: T) => void) => {
    return (value: T) => {
      job.reset();
      set(value);
    };
  };
  const setPositionAnd = changed(setPosition);
  const setFormatAnd = changed(setFormat);

  return (
    <SinglePdfTool
      title="Add page numbers"
      intro="Number the pages of a PDF. The text stays text, and links keep working."
      job={job}
    >
      {(file, ready) => (
        <>
          <div className="grid gap-6 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-semibold">
              Where
              <select
                className="field"
                value={position}
                onChange={(event) => {
                  setPositionAnd(event.target.value as Corner);
                }}
              >
                {POSITIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              How it reads
              <select
                className="field"
                value={format}
                onChange={(event) => {
                  setFormatAnd(event.target.value as Format);
                }}
              >
                {FORMATS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              First number
              <input
                type="number"
                min={0}
                max={9999}
                inputMode="numeric"
                className="field"
                value={start}
                onChange={(event) => {
                  job.reset();
                  const value = event.target.valueAsNumber;
                  setStart(Number.isFinite(value) ? Math.max(0, Math.round(value)) : 1);
                }}
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Size (points)
              <input
                type="number"
                min={6}
                max={48}
                inputMode="numeric"
                className="field"
                value={size}
                onChange={(event) => {
                  job.reset();
                  const value = event.target.valueAsNumber;
                  setSize(Number.isFinite(value) ? Math.min(48, Math.max(6, value)) : 12);
                }}
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold sm:col-span-2">
              Which pages (optional)
              <input
                className="field"
                placeholder={`All ${String(file.pages)} pages. Or, for example: 2-5, 8`}
                value={range}
                onChange={(event) => {
                  job.reset();
                  setRange(event.target.value);
                }}
              />
            </label>
          </div>
          <MetadataChoice
            file={file}
            keep={keepMetadata}
            onChange={(keep) => {
              job.reset();
              setKeepMetadata(keep);
            }}
          />
          <RunBar
            job={job}
            label="Add the numbers"
            disabled={!ready}
            onRun={() =>
              void job.start({
                kind: 'numbers',
                source: source(file),
                position,
                format,
                start,
                range,
                size,
                keepMetadata,
              })
            }
          />
        </>
      )}
    </SinglePdfTool>
  );
}

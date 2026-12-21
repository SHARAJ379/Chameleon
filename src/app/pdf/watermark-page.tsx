import { useState, type CSSProperties } from 'react';
import { Failure } from '@/engine/types.ts';
import { MetadataChoice } from './metadata-choice.tsx';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

/** Any picture the browser can read, as PNG bytes. */
async function toPng(file: File): Promise<Uint8Array<ArrayBuffer>> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });
  if (blob === null) throw new Failure('corrupt', 'That picture could not be read.');
  return new Uint8Array(await blob.arrayBuffer());
}

export function WatermarkPage() {
  const job = useJob();
  const [kind, setKind] = useState<'text' | 'image'>('text');
  const [text, setText] = useState('CONFIDENTIAL');
  const [image, setImage] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [opacity, setOpacity] = useState(30);
  const [rotation, setRotation] = useState(45);
  const [layout, setLayout] = useState<'single' | 'tiled'>('single');
  const [range, setRange] = useState('');
  const [size, setSize] = useState(64);
  const [keepMetadata, setKeepMetadata] = useState(false);

  return (
    <SinglePdfTool
      title="Add a watermark"
      intro="Put text or a picture over the pages of a PDF."
      job={job}
    >
      {(file, ready) => (
        <>
          <fieldset className="flex flex-wrap gap-6">
            <legend className="mb-2 font-display text-xl font-bold">What</legend>
            {(
              [
                ['text', 'Text'],
                ['image', 'A picture'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="kind"
                  className="focus-ring size-6 accent-skin-ink"
                  checked={kind === value}
                  onChange={() => {
                    job.reset();
                    setKind(value);
                  }}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {kind === 'text' ? (
            <label className="flex max-w-md flex-col gap-1 font-semibold">
              Text
              <input
                className="field"
                value={text}
                maxLength={60}
                onChange={(event) => {
                  job.reset();
                  setText(event.target.value);
                }}
              />
              <span className="text-sm font-normal text-muted-foreground">
                Latin letters and digits only. For other scripts, use a picture.
              </span>
            </label>
          ) : (
            <label className="flex max-w-md flex-col gap-1 font-semibold">
              Picture
              <input
                type="file"
                accept="image/*"
                className="field"
                onChange={(event) => {
                  job.reset();
                  const chosen = event.target.files?.[0];
                  setProblem(null);
                  setImage(null);
                  if (chosen) {
                    void toPng(chosen).then(setImage, () => {
                      setProblem('That picture could not be read.');
                    });
                  }
                }}
              />
              {problem !== null && (
                <span role="alert" className="font-semibold">
                  {problem}
                </span>
              )}
            </label>
          )}
          <div className="grid gap-6 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-semibold">
              Strength: {opacity}%
              <input
                type="range"
                min={5}
                max={100}
                className="slider focus-ring"
                style={{ '--pct': `${String(((opacity - 5) / 95) * 100)}%` } as CSSProperties}
                value={opacity}
                onChange={(event) => {
                  job.reset();
                  setOpacity(Number(event.target.value));
                }}
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Turn: {rotation}°
              <input
                type="range"
                min={0}
                max={90}
                className="slider focus-ring"
                style={{ '--pct': `${String((rotation / 90) * 100)}%` } as CSSProperties}
                value={rotation}
                onChange={(event) => {
                  job.reset();
                  setRotation(Number(event.target.value));
                }}
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Size (points tall)
              <input
                type="number"
                min={8}
                max={400}
                inputMode="numeric"
                className="field"
                value={size}
                onChange={(event) => {
                  job.reset();
                  const value = event.target.valueAsNumber;
                  setSize(Number.isFinite(value) ? Math.min(400, Math.max(8, value)) : 64);
                }}
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Layout
              <select
                className="field"
                value={layout}
                onChange={(event) => {
                  job.reset();
                  setLayout(event.target.value as 'single' | 'tiled');
                }}
              >
                <option value="single">One, in the middle</option>
                <option value="tiled">Repeated across the page</option>
              </select>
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
          <p className="text-sm text-muted-foreground">
            A watermark is drawn on top of the page. It can be removed again by anyone with a PDF
            editor, so it is a label, not protection.
          </p>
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
            label="Add the watermark"
            disabled={!ready || (kind === 'image' && image === null)}
            onRun={() => {
              const content = kind === 'text' || image === null ? { text } : { png: image };
              void job.start({
                kind: 'watermark',
                source: source(file),
                content,
                opacity: opacity / 100,
                rotation,
                layout,
                range,
                size,
                keepMetadata,
              });
            }}
          />
        </>
      )}
    </SinglePdfTool>
  );
}

import { useMemo, useState } from 'react';
import type { Box } from '@/engine/pdf/types.ts';
import { Problem } from '../problem.tsx';
import { Button } from '@/ui/primitives/button.tsx';
import { CropTool, CropToolPlaceholder } from '../presets/crop-tool.tsx';
import { PagePicker } from './page-picker.tsx';
import { MetadataChoice } from './metadata-choice.tsx';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source, type PdfFile } from './use-files.ts';
import { useJob, type Job } from './use-job.ts';
import { usePreview } from './use-preview.ts';

const WHOLE: Box = { x: 0.05, y: 0.05, width: 0.9, height: 0.9 };

export function CropPdfPage() {
  const job = useJob();
  return (
    <SinglePdfTool
      title="Crop a PDF"
      intro="Trim the margins, on every page or one page at a time."
      job={job}
    >
      {(file, ready) => <Cropper file={file} ready={ready} job={job} />}
    </SinglePdfTool>
  );
}

function Cropper({ file, ready, job }: { file: PdfFile; ready: boolean; job: Job }) {
  const [every, setEvery] = useState(true);
  const [page, setPage] = useState(0);
  const [all, setAll] = useState<Box>(WHOLE);
  const [own, setOwn] = useState<Record<number, Box>>({});
  const [keepMetadata, setKeepMetadata] = useState(false);
  const { preview, problem, expected, retry } = usePreview(file, page);

  const box = every ? all : (own[page] ?? WHOLE);
  const crop = useMemo(
    () =>
      preview === null
        ? null
        : {
            x: box.x * preview.width,
            y: box.y * preview.height,
            width: box.width * preview.width,
            height: box.height * preview.height,
          },
    [box, preview],
  );

  return (
    <>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-display text-xl font-bold">Crop</legend>
        {(
          [
            [true, 'Every page the same', 'One box for the whole PDF. Shown on the page below.'],
            [
              false,
              'Page by page',
              'Each page can have its own box. Pages you skip stay as they are.',
            ],
          ] as const
        ).map(([value, label, hint]) => (
          <label key={label} className="flex gap-3">
            <input
              type="radio"
              name="scope"
              className="focus-ring mt-0.5 size-6 accent-skin-ink"
              checked={every === value}
              onChange={() => {
                job.reset();
                setEvery(value);
              }}
            />
            <span>
              <b>{label}.</b> {hint}
            </span>
          </label>
        ))}
      </fieldset>
      <PagePicker page={page} pages={file.pages} onChange={setPage} />
      {problem !== null && <Problem message={problem} onRetry={retry} />}
      {preview === null && problem === null && <CropToolPlaceholder image={expected} />}
      {preview !== null && crop !== null && (
        <CropTool
          src={preview.url}
          image={{ width: preview.width, height: preview.height }}
          crop={crop}
          ratios={{ min: 0, max: Infinity }}
          label="Area to keep"
          onChange={(next) => {
            job.reset();
            const fraction = {
              x: next.x / preview.width,
              y: next.y / preview.height,
              width: next.width / preview.width,
              height: next.height / preview.height,
            };
            if (every) setAll(fraction);
            else setOwn((boxes) => ({ ...boxes, [page]: fraction }));
          }}
        />
      )}
      {!every && own[page] !== undefined && (
        <Button
          variant="ghost"
          className="self-start"
          onClick={() => {
            job.reset();
            setOwn((boxes) => {
              return Object.fromEntries(
                Object.entries(boxes).filter(([key]) => Number(key) !== page),
              );
            });
          }}
        >
          Leave this page uncropped
        </Button>
      )}
      <p className="text-sm text-muted-foreground">
        The cut hides the rest of each page, and the file keeps it. Don’t use this to hide private
        details: anyone with a PDF editor can bring the hidden part back.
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
        label="Crop"
        disabled={!ready || (!every && Object.keys(own).length === 0)}
        onRun={() =>
          void job.start({
            kind: 'crop',
            source: source(file),
            keepMetadata,
            boxes: every
              ? [{ page: null, box: all }]
              : Object.entries(own).map(([index, value]) => ({ page: Number(index), box: value })),
          })
        }
      />
    </>
  );
}

import { useMemo, useState } from 'react';
import type { Box } from '@/engine/pdf/types.ts';
import { Problem } from '../problem.tsx';
import { Button } from '@/ui/primitives/button.tsx';
import { PagePicker } from '../pdf/page-picker.tsx';
import { MetadataChoice } from '../pdf/metadata-choice.tsx';
import { RunBar } from '../pdf/results.tsx';
import { SinglePdfTool } from '../pdf/single.tsx';
import { source, type PdfFile } from '../pdf/use-files.ts';
import { useJob, type Job } from '../pdf/use-job.ts';
import { usePreview } from '../pdf/use-preview.ts';
import { CropTool, CropToolPlaceholder, fit } from '../presets/crop-tool.tsx';
import { unbroken } from '../units.ts';
import { SignatureMaker, type Signature } from './signature-maker.tsx';

export function SignPage() {
  const job = useJob();
  const [signature, setSignature] = useState<Signature | null>(null);
  return (
    <SinglePdfTool
      title="Sign a PDF"
      intro="Draw, type or upload your signature, then place it on any page."
      job={job}
    >
      {(file, ready) => (
        <>
          <SignatureMaker
            signature={signature}
            onChange={(next) => {
              job.reset();
              setSignature(next);
            }}
          />
          {signature !== null && (
            <Placer file={file} ready={ready} signature={signature} job={job} />
          )}
          <p className="leaf-sm border-2 border-foreground p-3 text-sm font-semibold">
            This puts a picture of your signature on the page. It is not a certified digital
            signature, and it does not prove who signed or that the file was not changed afterwards.
            Some offices want a certified signature instead.
          </p>
        </>
      )}
    </SinglePdfTool>
  );
}

/** Starts at the lower right, a quarter of the page wide. */
function starting(aspect: number, shape: number): Box {
  const width = 0.28;
  const height = (width * shape) / aspect;
  return { x: 0.62, y: Math.max(0, 0.86 - height), width, height };
}

function Placer({
  file,
  ready,
  signature,
  job,
}: {
  file: PdfFile;
  ready: boolean;
  signature: Signature;
  job: Job;
}) {
  const [page, setPage] = useState(0);
  const [keepMetadata, setKeepMetadata] = useState(false);
  const [placements, setPlacements] = useState<Record<number, Box>>({});
  const { preview, problem, expected, retry } = usePreview(file, page);
  const aspect = signature.width / signature.height;
  // The box is kept as fractions of the page, so it holds when the preview is redrawn.
  const here = placements[page];
  const shape = preview === null ? 1 : preview.width / preview.height;
  const crop = useMemo(
    () =>
      preview === null || here === undefined
        ? null
        : {
            x: here.x * preview.width,
            y: here.y * preview.height,
            width: here.width * preview.width,
            height: here.height * preview.height,
          },
    [here, preview],
  );
  const place = (box: Box) => {
    job.reset();
    setPlacements((all) => ({ ...all, [page]: box }));
  };
  const count = Object.keys(placements).length;

  return (
    <section aria-label="Place the signature" className="flex flex-col gap-4">
      <h2 className="font-display text-2xl font-bold">Place it</h2>
      <PagePicker page={page} pages={file.pages} onChange={setPage} />
      {problem !== null && <Problem message={problem} onRetry={retry} />}
      {preview === null && problem === null && here !== undefined && (
        <CropToolPlaceholder image={expected} />
      )}
      {preview !== null && crop !== null && here !== undefined && (
        <CropTool
          src={preview.url}
          image={{ width: preview.width, height: preview.height }}
          crop={crop}
          ratios={{ min: aspect, max: aspect }}
          place={{ src: signature.url, label: 'Signature' }}
          onChange={(next) => {
            place({
              x: next.x / preview.width,
              y: next.y / preview.height,
              width: next.width / preview.width,
              height: next.height / preview.height,
            });
          }}
        />
      )}
      {problem === null && here === undefined && (
        <div className="flex flex-col gap-3">
          <div className="bg-muted outline outline-border" style={fit(expected, '50vh')}>
            {preview === null ? (
              <p role="status" className="grid size-full place-items-center">
                Drawing the page…
              </p>
            ) : (
              <img src={preview.url} alt={`Page ${String(page + 1)}`} className="block size-full" />
            )}
          </div>
          <Button
            className="self-start"
            disabled={preview === null}
            onClick={() => {
              place(starting(aspect, shape));
            }}
          >
            Put the signature on this page
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {here !== undefined && (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                job.reset();
                setPlacements((all) => {
                  return Object.fromEntries(
                    Object.entries(all).filter(([key]) => Number(key) !== page),
                  );
                });
              }}
            >
              Take it off this page
            </Button>
            {file.pages > 1 && (
              <Button
                variant="ghost"
                onClick={() => {
                  job.reset();
                  setPlacements(
                    Object.fromEntries(Array.from({ length: file.pages }, (_, i) => [i, here])),
                  );
                }}
              >
                Same place on every page
              </Button>
            )}
          </>
        )}
      </div>
      <p className="text-sm">
        {count === 0
          ? 'No page has a signature yet.'
          : unbroken(
              `The signature will go on ${String(count)} ${count === 1 ? 'page' : 'pages'}.`,
            )}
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
        label="Sign the PDF"
        disabled={!ready || count === 0}
        onRun={() =>
          void (async () => {
            const png = new Uint8Array(await signature.png.arrayBuffer());
            void job.start({
              kind: 'sign',
              source: source(file),
              png,
              keepMetadata,
              placements: Object.entries(placements).map(([index, box]) => ({
                page: Number(index),
                box,
              })),
            });
          })()
        }
      />
    </section>
  );
}

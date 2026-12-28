import { Archive, Download, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import type { PdfDone } from '@/engine/pdf/types.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { remedyFor } from '../converter/retry.ts';
import { ShareButton } from '../share-button.tsx';
import { formatBytes, unbroken } from '../units.ts';
import type { Job } from './use-job.ts';

/** More than this and the list is in the ZIP only. */
const LISTED = 12;

export function RunBar({
  job,
  label,
  disabled,
  onRun,
}: {
  job: Job;
  label: string;
  disabled: boolean;
  onRun: () => void;
}) {
  const { result, busy, progress } = job;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={disabled || busy} onClick={onRun}>
          {label}
        </Button>
        {busy && (
          <>
            <progress
              className="progress max-w-64"
              max={1}
              value={progress ?? 0}
              aria-label="Progress"
            />
            <Button variant="ghost" onClick={job.cancel}>
              Cancel
            </Button>
          </>
        )}
      </div>
      {result?.ok === false && (
        <p role="alert" className="flex gap-2 font-semibold">
          <TriangleAlert className="size-5 shrink-0 translate-y-0.5" aria-hidden="true" />
          {unbroken(result.message)}
        </p>
      )}
      {result?.ok === false && remedyFor(result.code) === 'again' && (
        <Button className="self-start" onClick={onRun}>
          Try again
        </Button>
      )}
      {result?.ok === true && <Done result={result} />}
    </div>
  );
}

function Done({ result }: { result: PdfDone }) {
  const { files, zip, warnings } = result;
  const links = useMemo(
    () => ({
      files: files
        .slice(0, LISTED)
        .map((file) => ({ ...file, url: URL.createObjectURL(file.blob) })),
      zip: zip === null ? null : URL.createObjectURL(zip),
    }),
    [files, zip],
  );
  useEffect(
    () => () => {
      for (const { url } of links.files) URL.revokeObjectURL(url);
      if (links.zip !== null) URL.revokeObjectURL(links.zip);
    },
    [links],
  );

  return (
    <section aria-label="Result" className="leaf-sm flex flex-col gap-3 border border-border p-4">
      <p role="status" className="font-semibold">
        Done: {files.length} {files.length === 1 ? 'file' : 'files'}
      </p>
      {warnings.map((warning) => (
        <p key={warning} className="flex gap-2 text-sm">
          <TriangleAlert className="size-4 shrink-0 translate-y-0.5" aria-hidden="true" />
          {unbroken(warning)}
        </p>
      ))}
      {links.zip !== null && zip !== null && (
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <a href={links.zip} download="chameleon.zip">
              <Archive aria-hidden="true" /> Download all as ZIP
            </a>
          </Button>
          <ShareButton blob={zip} name="chameleon.zip" />
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {links.files.map(({ name, url, blob }) => (
          <li key={name} className="flex flex-wrap items-center gap-3">
            <Button asChild variant={links.zip === null ? 'default' : 'ghost'}>
              <a href={url} download={name}>
                <Download aria-hidden="true" /> {name}
              </a>
            </Button>
            <ShareButton blob={blob} name={name} />
            <span className="text-sm text-muted-foreground">{formatBytes(blob.size)}</span>
          </li>
        ))}
      </ul>
      {files.length > LISTED && <p className="text-sm">The rest are in the ZIP.</p>}
    </section>
  );
}

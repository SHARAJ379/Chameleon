import { useEffect, useState } from 'react';
import type { Found } from '@/engine/metadata.ts';
import { runPdf } from './runner.ts';
import { source, type PdfFile } from './use-files.ts';

/** The details a PDF carries today, found when it is opened. null while looking. */
export function useFound(file: PdfFile): Found[] | null {
  // The answer is kept with the file it belongs to, so a new file starts again from "looking".
  const [answer, setAnswer] = useState<{ file: PdfFile; found: Found[] } | null>(null);
  useEffect(() => {
    const task = runPdf({ kind: 'inspect', source: source(file) });
    void task.result.then((result) => {
      if (result !== null) setAnswer({ file, found: result.ok ? (result.found ?? []) : [] });
    });
    return task.cancel;
  }, [file]);
  return answer?.file === file ? answer.found : null;
}

export function FoundList({ found }: { found: readonly Found[] }) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {found.map(({ group, label, value }, index) => (
        <li key={`${label}-${String(index)}`} className="break-words">
          <b>{label}:</b> {value} <span className="text-muted-foreground">({group})</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The choice on the export screen. Removing is the default, and the list shows exactly what that
 * takes out of this file.
 */
export function MetadataChoice({
  file,
  keep,
  onChange,
}: {
  file: PdfFile;
  keep: boolean;
  onChange: (keep: boolean) => void;
}) {
  const found = useFound(file);
  return (
    <fieldset className="leaf-sm flex flex-col gap-3 border border-border p-4">
      <legend className="px-1 font-display text-xl font-bold">Hidden details in this PDF</legend>
      <label className="flex gap-3">
        <input
          type="checkbox"
          className="focus-ring mt-0.5 size-6 shrink-0 accent-skin-ink"
          checked={!keep}
          onChange={(event) => {
            onChange(!event.target.checked);
          }}
        />
        <span>
          <b>Remove them from the new PDF.</b> Title, author, subject, keywords, creator, producer,
          dates and XMP data.
        </span>
      </label>
      {found === null && <p className="text-sm">Looking…</p>}
      {found?.length === 0 && (
        <p className="text-sm">This PDF carries none, so the new one has none either way.</p>
      )}
      {found !== null && found.length !== 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">
            {keep
              ? 'These stay in the new PDF, exactly as they are:'
              : 'These will be removed from the new PDF:'}
          </p>
          <FoundList found={found} />
        </div>
      )}
    </fieldset>
  );
}

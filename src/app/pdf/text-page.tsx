import { useState } from 'react';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

export function TextPage() {
  const job = useJob();
  const [format, setFormat] = useState<'txt' | 'md'>('txt');
  return (
    <SinglePdfTool
      title="PDF to text"
      intro="Pull the text out of a PDF, as plain text or Markdown."
      job={job}
    >
      {(file, ready) => (
        <>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 font-display text-xl font-bold">Save as</legend>
            {(
              [
                ['txt', 'Plain text', 'Just the words, page by page.'],
                [
                  'md',
                  'Markdown',
                  'Headings and bullet lists are guessed from letter sizes. Tables and columns are not rebuilt.',
                ],
              ] as const
            ).map(([value, label, hint]) => (
              <label key={value} className="flex gap-3">
                <input
                  type="radio"
                  name="format"
                  className="focus-ring mt-0.5 size-6 accent-skin-ink"
                  checked={format === value}
                  onChange={() => {
                    job.reset();
                    setFormat(value);
                  }}
                />
                <span>
                  <b>{label}.</b> {hint}
                </span>
              </label>
            ))}
          </fieldset>
          <p className="text-sm text-muted-foreground">
            This reads the text that is already in the PDF. A scanned PDF is only pictures of pages,
            so there is nothing to read. Reading text from pictures (OCR) is planned, not built yet.
          </p>
          <RunBar
            job={job}
            label="Get the text"
            disabled={!ready}
            onRun={() => void job.start({ kind: 'text', source: source(file), format })}
          />
        </>
      )}
    </SinglePdfTool>
  );
}

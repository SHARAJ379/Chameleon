import { useState } from 'react';
import { parseRanges } from '@/engine/pdf/build.ts';
import type { PageRef } from '@/engine/pdf/types.ts';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

/** Remove pages and Extract pages are the same tool facing opposite ways. */
function PageRanges({ mode }: { mode: 'remove' | 'extract' }) {
  const job = useJob();
  const [ranges, setRanges] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const remove = mode === 'remove';

  return (
    <SinglePdfTool
      title={remove ? 'Remove pages' : 'Extract pages'}
      intro={
        remove
          ? 'Delete the pages you don’t want from a PDF.'
          : 'Keep only the pages you want, in a new PDF.'
      }
      job={job}
    >
      {(file, ready) => (
        <>
          <label className="flex max-w-xl flex-col gap-1 font-semibold">
            {remove ? 'Pages to remove' : 'Pages to keep'}
            <input
              className="field"
              placeholder="For example: 2, 5-7, 9-"
              aria-describedby="ranges-help"
              value={ranges}
              onChange={(event) => {
                job.reset();
                setProblem(null);
                setRanges(event.target.value);
              }}
            />
            <span id="ranges-help" className="text-sm font-normal text-muted-foreground">
              This PDF has {file.pages} {file.pages === 1 ? 'page' : 'pages'}.
              {remove
                ? ' The others stay in their order.'
                : ' They are saved in the order you list them.'}
            </span>
          </label>
          {problem !== null && (
            <p role="alert" className="font-semibold">
              {problem}
            </p>
          )}
          <RunBar
            job={job}
            label={remove ? 'Remove them' : 'Extract them'}
            disabled={!ready || ranges.trim() === ''}
            onRun={() => {
              try {
                const chosen = parseRanges(ranges, file.pages).flat();
                const keep = remove
                  ? Array.from({ length: file.pages }, (_, i) => i).filter(
                      (i) => !chosen.includes(i),
                    )
                  : [...new Set(chosen)];
                if (keep.length === 0) {
                  setProblem('That would leave no pages. Keep at least one.');
                  return;
                }
                const pages: PageRef[] = keep.map((page) => ({ source: 0, page, rotate: 0 }));
                const base = file.name.replace(/\.[^.]*$/, '');
                void job.start({
                  kind: 'build',
                  sources: [source(file)],
                  outputs: [{ name: `${base}-${remove ? 'removed' : 'extracted'}.pdf`, pages }],
                  layout: { size: 'fit', margin: 0 },
                });
              } catch (error) {
                setProblem(error instanceof Error ? error.message : String(error));
              }
            }}
          />
        </>
      )}
    </SinglePdfTool>
  );
}

export const RemovePagesPage = () => <PageRanges mode="remove" />;
export const ExtractPagesPage = () => <PageRanges mode="extract" />;

import { useState } from 'react';
import type { ImageLayout } from '@/engine/pdf/types.ts';
import { ACCEPT } from '@/engine/registry.ts';
import { Drop } from './drop.tsx';
import { FileRow } from './file-row.tsx';
import { RunBar } from './results.tsx';
import { Sortable } from './sortable.tsx';
import { ToolPage } from './tool-page.tsx';
import { source, useFiles } from './use-files.ts';
import { useJob } from './use-job.ts';

export function MergePage() {
  return (
    <Combine
      title="Merge PDFs and pictures"
      intro="Put PDFs and pictures in the order you want, and save them as one PDF."
      dropTitle="Drop PDFs and pictures here."
      accept={`application/pdf,.pdf,${ACCEPT}`}
      name="merged.pdf"
    />
  );
}

export function ImagesToPdfPage() {
  return (
    <Combine
      title="Pictures to PDF"
      intro="Turn pictures into a PDF, one to a page."
      dropTitle="Drop pictures here."
      accept={ACCEPT}
      name="pictures.pdf"
    />
  );
}

function Combine(props: {
  title: string;
  intro: string;
  dropTitle: string;
  accept: string;
  name: string;
}) {
  const { files, ready, add, unlock, retry, remove, reorder } = useFiles();
  const job = useJob();
  const [layout, setLayout] = useState<ImageLayout>({ size: 'a4', margin: 36 });
  const usable = files.length > 0 && files.every((file) => file.status === 'ready');

  const run = () =>
    void job.start({
      kind: 'build',
      sources: files.map(source),
      outputs: [
        {
          name: props.name,
          pages: files.flatMap((file, at) =>
            Array.from({ length: file.pages }, (_, page) => ({
              source: at,
              page,
              rotate: 0 as const,
            })),
          ),
        },
      ],
      layout,
    });

  return (
    <ToolPage title={props.title} intro={props.intro}>
      <Drop
        title={props.dropTitle}
        accept={props.accept}
        multiple
        onFiles={(added) => {
          job.reset();
          add(added);
        }}
      />
      {files.length > 0 && (
        <>
          <Sortable
            items={files}
            onReorder={(next) => {
              job.reset();
              reorder(next);
            }}
            label={(file) => file.name}
            className="flex flex-col gap-2"
          >
            {(file, handle) => (
              <FileRow
                file={file}
                handle={handle}
                onRemove={() => {
                  job.reset();
                  remove(file.id);
                }}
                onRetry={() => {
                  retry(file);
                }}
                onUnlock={(password) => {
                  unlock(file, password);
                }}
              />
            )}
          </Sortable>
          {files.some((file) => !file.isPdf) && (
            <fieldset className="grid max-w-xl gap-4 sm:grid-cols-2">
              <legend className="mb-2 font-display text-xl font-bold">Picture pages</legend>
              <label className="flex flex-col gap-1 font-semibold">
                Page size
                <select
                  className="field"
                  value={layout.size}
                  onChange={(event) => {
                    job.reset();
                    setLayout({ ...layout, size: event.target.value as ImageLayout['size'] });
                  }}
                >
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                  <option value="fit">Fit to picture</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 font-semibold">
                Margin
                <select
                  className="field"
                  value={layout.margin}
                  onChange={(event) => {
                    job.reset();
                    setLayout({ ...layout, margin: Number(event.target.value) });
                  }}
                >
                  <option value={0}>None</option>
                  <option value={18}>Small (6 mm)</option>
                  <option value={36}>Medium (13 mm)</option>
                  <option value={72}>Large (25 mm)</option>
                </select>
              </label>
            </fieldset>
          )}
          <RunBar job={job} label="Make the PDF" disabled={!ready || !usable} onRun={run} />
        </>
      )}
    </ToolPage>
  );
}

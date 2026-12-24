import type { ReactNode } from 'react';
import { Drop } from './drop.tsx';
import { FileRow } from './file-row.tsx';
import { ToolPage } from './tool-page.tsx';
import { useFiles, type PdfFile } from './use-files.ts';
import type { Job } from './use-job.ts';

/** The frame for tools that work on one PDF. */
export function SinglePdfTool({
  title,
  intro,
  job,
  children,
}: {
  title: string;
  intro: string;
  job: Job;
  children: (file: PdfFile, ready: boolean) => ReactNode;
}) {
  const { files, ready, add, unlock, retry, remove } = useFiles({ single: true });
  const file = files[0];
  return (
    <ToolPage title={title} intro={intro}>
      <Drop
        title="Drop a PDF here."
        accept="application/pdf,.pdf"
        multiple={false}
        onFiles={(added) => {
          job.reset();
          add(added);
        }}
      />
      {file && (
        <>
          <FileRow
            file={file}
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
          {file.status === 'ready' && file.isPdf && (
            <div key={file.id} className="flex flex-col gap-6">
              {children(file, ready)}
            </div>
          )}
          {!file.isPdf && (
            <p role="alert" className="font-semibold">
              That isn’t a PDF.
            </p>
          )}
        </>
      )}
    </ToolPage>
  );
}

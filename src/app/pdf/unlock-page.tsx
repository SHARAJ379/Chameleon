import { useState } from 'react';
import { MetadataChoice } from './metadata-choice.tsx';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

export function UnlockPage() {
  const job = useJob();
  const [keepMetadata, setKeepMetadata] = useState(false);
  return (
    <SinglePdfTool
      title="Unlock a PDF"
      intro="Take the password off a PDF, when you know the password."
      job={job}
    >
      {(file, ready) => (
        <>
          <p className="leaf-sm border-2 border-foreground p-3 text-sm font-semibold">
            This only works with the password. Chameleon never guesses, tries or gets around a
            password. If you don’t have it, ask whoever locked the file.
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
            label="Remove the password"
            disabled={!ready}
            onRun={() => void job.start({ kind: 'unlock', source: source(file), keepMetadata })}
          />
        </>
      )}
    </SinglePdfTool>
  );
}

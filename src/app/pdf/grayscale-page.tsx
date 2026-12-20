import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

export function GrayscalePage() {
  const job = useJob();
  return (
    <SinglePdfTool title="Grayscale PDF" intro="Remove the color from every page." job={job}>
      {(file, ready) => (
        <>
          <p className="leaf-sm border-2 border-foreground p-3 font-semibold">
            This redraws every page as a picture: text can no longer be selected or searched, and
            links stop working.
          </p>
          <RunBar
            job={job}
            label="Make it gray"
            disabled={!ready}
            onRun={() => void job.start({ kind: 'grayscale', source: source(file) })}
          />
        </>
      )}
    </SinglePdfTool>
  );
}

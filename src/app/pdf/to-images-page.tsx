import { useState } from 'react';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

export function ToImagesPage() {
  const job = useJob();
  const [format, setFormat] = useState<'jpg' | 'png'>('jpg');
  const [dpi, setDpi] = useState(150);
  return (
    <SinglePdfTool title="PDF to pictures" intro="Save every page as a JPG or PNG." job={job}>
      {(file, ready) => (
        <>
          <div className="grid max-w-xl gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-semibold">
              Format
              <select
                className="field"
                value={format}
                onChange={(event) => {
                  job.reset();
                  setFormat(event.target.value as 'jpg' | 'png');
                }}
              >
                <option value="jpg">JPG</option>
                <option value="png">PNG</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Sharpness
              <select
                className="field"
                value={dpi}
                onChange={(event) => {
                  job.reset();
                  setDpi(Number(event.target.value));
                }}
              >
                <option value={96}>Screen (96 dpi)</option>
                <option value={150}>Good (150 dpi)</option>
                <option value={300}>Print (300 dpi)</option>
              </select>
            </label>
          </div>
          <RunBar
            job={job}
            label="Make pictures"
            disabled={!ready}
            onRun={() => void job.start({ kind: 'images', source: source(file), format, dpi })}
          />
        </>
      )}
    </SinglePdfTool>
  );
}

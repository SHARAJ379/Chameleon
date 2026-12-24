import { useEffect, useState } from 'react';
import type { Found } from '@/engine/metadata.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { remedyFor } from '../converter/retry.ts';
import { Problem } from '../problem.tsx';
import { Drop } from './drop.tsx';
import { FoundList } from './metadata-choice.tsx';
import { RunBar } from './results.tsx';
import { preparePdf, runPdf } from './runner.ts';
import { ToolPage } from './tool-page.tsx';
import { useJob } from './use-job.ts';

type Looked =
  | { file: File; state: 'done'; found: Found[] }
  | { file: File; state: 'failed'; message: string; again: boolean };

export function MetadataPage() {
  const job = useJob();
  const [chosen, setChosen] = useState<File | null>(null);
  const [tries, setTries] = useState(0);
  const [looked, setLooked] = useState<Looked | null>(null);

  useEffect(() => {
    void preparePdf().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (chosen === null) return;
    const task = runPdf({ kind: 'inspect', source: { file: chosen, name: chosen.name } });
    void task.result.then((result) => {
      if (result === null) return;
      setLooked(
        result.ok
          ? { file: chosen, state: 'done', found: result.found ?? [] }
          : {
              file: chosen,
              state: 'failed',
              message: result.message,
              again: remedyFor(result.code) === 'again',
            },
      );
    });
    return task.cancel;
  }, [chosen, tries]);
  // What was found belongs to one file. A newly chosen file has no answer yet.
  const answer = looked?.file === chosen ? looked : null;

  return (
    <ToolPage
      title="Hidden details cleaner"
      intro="See what a picture or PDF gives away, such as where it was taken, with what, and by whom. Then remove it."
    >
      <Drop
        title="Drop a picture or a PDF here."
        accept="application/pdf,.pdf,image/*"
        multiple={false}
        onFiles={(files) => {
          job.reset();
          setChosen([...files][0] ?? null);
        }}
      />
      {chosen !== null && answer === null && <p role="status">Looking inside {chosen.name}…</p>}
      {answer?.state === 'failed' && (
        <Problem
          message={answer.message}
          onRetry={
            answer.again
              ? () => {
                  setLooked(null);
                  setTries(tries + 1);
                }
              : undefined
          }
        />
      )}
      {chosen !== null && answer?.state === 'done' && (
        <section aria-label="What was found" className="flex flex-col gap-4">
          <h2 className="font-display text-2xl font-bold">In {chosen.name}</h2>
          {answer.found.length === 0 ? (
            <p role="status">Nothing hidden was found. The file is already clean.</p>
          ) : (
            <FoundList found={answer.found} />
          )}
          <p className="text-sm text-muted-foreground">
            This only covers details stored beside the content. Names or places that appear in the
            picture or the text itself are not touched.
          </p>
          {answer.found.length > 0 && (
            <RunBar
              job={job}
              label="Remove these details"
              disabled={false}
              onRun={() =>
                void job.start({ kind: 'clean', source: { file: chosen, name: chosen.name } })
              }
            />
          )}
          {answer.found.length === 0 && (
            <Button
              variant="ghost"
              className="self-start"
              onClick={() => {
                setChosen(null);
                setLooked(null);
              }}
            >
              Check another file
            </Button>
          )}
        </section>
      )}
    </ToolPage>
  );
}

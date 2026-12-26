import { RotateCw, Trash2 } from 'lucide-react';
import { Problem } from '../problem.tsx';
import { useEffect, useState } from 'react';
import { parseRanges } from '@/engine/pdf/build.ts';
import type { PageRef, Rotation } from '@/engine/pdf/types.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { outputName } from '../converter/names.ts';
import { RunBar } from './results.tsx';
import { runPdf } from './runner.ts';
import { SinglePdfTool } from './single.tsx';
import { Sortable } from './sortable.tsx';
import { source, type PdfFile } from './use-files.ts';
import { useJob, type Job } from './use-job.ts';

interface Page {
  id: string;
  page: number;
  rotate: Rotation;
}

/** Split PDF and Rotate PDF are parts of Organize, under the names that people look for. */
type Mode = 'organize' | 'split' | 'rotate';

const TEXTS: Record<Mode, { title: string; intro: string }> = {
  organize: {
    title: 'Organize and split',
    intro: 'Reorder, turn and delete pages, or split a PDF into several.',
  },
  split: { title: 'Split PDF', intro: 'Cut a PDF into several, page by page or by ranges.' },
  rotate: { title: 'Rotate PDF', intro: 'Turn pages the right way up, one by one or all at once.' },
};

function PageTool({ mode }: { mode: Mode }) {
  const job = useJob();
  return (
    <SinglePdfTool {...TEXTS[mode]} job={job}>
      {(file, ready) => <Pages mode={mode} file={file} ready={ready} job={job} />}
    </SinglePdfTool>
  );
}

export const OrganizePage = () => <PageTool mode="organize" />;
export const SplitPage = () => <PageTool mode="split" />;
export const RotatePage = () => <PageTool mode="rotate" />;

const turned = (page: Page): Page => ({ ...page, rotate: ((page.rotate + 90) % 360) as Rotation });

function useThumbnails(file: PdfFile) {
  const [urls, setUrls] = useState<Record<number, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const made: string[] = [];
    const task = runPdf(
      { kind: 'thumbnails', source: source(file) },
      {
        thumbnail: (page, blob) => {
          const url = URL.createObjectURL(blob);
          made.push(url);
          setUrls((all) => ({ ...all, [page]: url }));
        },
      },
    );
    void task.result.then((result) => {
      if (result?.ok === false) setProblem(result.message);
    });
    return () => {
      task.cancel();
      for (const url of made) URL.revokeObjectURL(url);
    };
  }, [file, tries]);
  const retry = () => {
    setProblem(null);
    setTries(tries + 1);
  };
  return { urls, problem, retry };
}

function Pages({
  mode,
  file,
  ready,
  job,
}: {
  mode: Mode;
  file: PdfFile;
  ready: boolean;
  job: Job;
}) {
  const { urls: thumbnails, problem: previewProblem, retry } = useThumbnails(file);
  const [pages, setPages] = useState<Page[]>(() =>
    Array.from({ length: file.pages }, (_, page) => ({ id: String(page), page, rotate: 0 })),
  );
  const [how, setHow] = useState<'one' | 'each' | 'ranges'>(mode === 'split' ? 'each' : 'one');
  const [ranges, setRanges] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const change = (next: Page[]) => {
    job.reset();
    setPages(next);
  };

  const save = () => {
    setProblem(null);
    const refs: PageRef[] = pages.map(({ page, rotate }) => ({ source: 0, page, rotate }));
    let groups: PageRef[][];
    try {
      // Ranges count the pages as they are arranged here.
      groups =
        how === 'one'
          ? [refs]
          : how === 'each'
            ? refs.map((ref) => [ref])
            : parseRanges(ranges, refs.length).map((group) => group.flatMap((i) => refs[i] ?? []));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      return;
    }
    const taken = new Set<string>();
    const outputs = groups.map((group, i) => {
      const base = file.name.replace(/\.[^.]*$/, '');
      const whole = mode === 'rotate' ? '-rotated' : '-edited';
      const suffix = how === 'one' ? whole : `-part-${String(i + 1)}`;
      const name = outputName(`${base}${suffix}.pdf`, 'pdf', taken);
      taken.add(name.toLowerCase());
      return { name, pages: group };
    });
    void job.start({
      kind: 'build',
      sources: [source(file)],
      outputs,
      layout: { size: 'fit', margin: 0 },
    });
  };

  const picture = (page: Page) => (
    <>
      <div className="flex aspect-square items-center justify-center overflow-hidden bg-muted">
        {thumbnails[page.page] !== undefined && (
          <img
            src={thumbnails[page.page]}
            alt={`Page ${String(page.page + 1)}`}
            className="max-h-full max-w-full transition-transform"
            style={{ transform: `rotate(${String(page.rotate)}deg)` }}
          />
        )}
      </div>
      <p className="text-center text-sm font-semibold">Page {page.page + 1}</p>
    </>
  );
  const turnButton = (page: Page) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Turn page ${String(page.page + 1)}`}
      onClick={() => {
        change(pages.map((each) => (each.id === page.id ? turned(each) : each)));
      }}
    >
      <RotateCw />
    </Button>
  );
  const grid = 'grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6';
  const card = 'leaf-sm flex flex-col gap-1 border border-border bg-background p-2';

  return (
    <>
      {previewProblem !== null && <Problem message={previewProblem} onRetry={retry} />}
      {mode === 'rotate' && (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            change(pages.map(turned));
          }}
        >
          <RotateCw /> Turn all pages
        </Button>
      )}
      {mode !== 'organize' ? (
        <ul className={grid}>
          {pages.map((page) => (
            <li key={page.id} className={card}>
              {picture(page)}
              {mode === 'rotate' && <div className="flex justify-center">{turnButton(page)}</div>}
            </li>
          ))}
        </ul>
      ) : (
        <Sortable
          items={pages}
          onReorder={change}
          label={(page) => `page ${String(page.page + 1)}`}
          className={grid}
        >
          {(page, handle) => (
            <div className={card}>
              {picture(page)}
              <div className="flex justify-between">
                {handle}
                {turnButton(page)}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete page ${String(page.page + 1)}`}
                  disabled={pages.length === 1}
                  onClick={() => {
                    change(pages.filter((each) => each.id !== page.id));
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          )}
        </Sortable>
      )}
      {mode !== 'rotate' && (
        <div className="flex max-w-xl flex-col gap-3">
          <label className="flex flex-col gap-1 font-semibold">
            Save as
            <select
              className="field"
              value={how}
              onChange={(event) => {
                job.reset();
                setHow(event.target.value as typeof how);
              }}
            >
              {mode === 'organize' && <option value="one">One PDF</option>}
              <option value="each">A PDF for every page</option>
              <option value="ranges">Page ranges</option>
            </select>
          </label>
          {how === 'ranges' && (
            <label className="flex flex-col gap-1 font-semibold">
              Ranges, one PDF each
              <input
                className="field"
                placeholder="1-3, 4, 5-"
                value={ranges}
                onChange={(event) => {
                  job.reset();
                  setRanges(event.target.value);
                }}
              />
            </label>
          )}
          {problem !== null && (
            <p role="alert" className="font-semibold">
              {problem}
            </p>
          )}
        </div>
      )}
      <RunBar job={job} label="Save" disabled={!ready} onRun={save} />
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { detectFormat } from '@/engine/image/inspect.ts';
import { isPdf } from '@/engine/pdf/build.ts';
import type { PdfJob } from '@/engine/pdf/types.ts';
import type { MakeResult } from '@/engine/preset/types.ts';
import { ACCEPT } from '@/engine/registry.ts';
import type { Preset } from '@/presets/types.ts';
import { byteRange } from '@/presets/validate.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { startRun } from '../activity.ts';
import { remedyFor } from '../converter/retry.ts';
import { LIMITS } from '../converter/store.ts';
import { Drop } from '../pdf/drop.tsx';
import { PDF_LIMITS, preparePdf, runPdf } from '../pdf/runner.ts';
import { Problem } from '../problem.tsx';
import { unbroken } from '../units.ts';
import { Result } from './common.tsx';
import { ask, preparePresets } from './runner.ts';

interface Outcome {
  result: MakeResult;
  /** A PDF that Light compression couldn't get small enough, which Strong might. */
  strong?: File;
  /** A PDF that is under the smallest size the form takes. */
  small?: File;
}

const fail = (message: string): Outcome => ({
  result: { ok: false, code: 'unsupported', message },
});

/** For documents: a file that already fits is left alone, and only one that is too big changes. */
export function FileFlow({ preset }: { preset: Preset }) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [last, setLast] = useState<(() => Promise<Outcome>) | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const newest = useRef(0);
  const takesPictures = preset.formats.includes('jpg');

  useEffect(() => {
    // A failed load is reported by the job that needs it.
    void Promise.all([preparePdf(), preparePresets()]).then(
      () => {
        setReady(true);
      },
      () => undefined,
    );
  }, []);

  const run = async (work: () => Promise<Outcome>) => {
    const turn = ++newest.current;
    setOutcome(null);
    setLast(() => work);
    setBusy(true);
    const end = startRun();
    const next = await work();
    end();
    if (turn !== newest.current) return;
    setOutcome(next);
    setBusy(false);
  };

  const { result, strong, small } = outcome ?? {};
  return (
    <>
      {ready && <span hidden data-testid="tools-ready" />}
      <Drop
        title={takesPictures ? 'Drop a PDF or a picture here.' : 'Drop a PDF or a scan here.'}
        note={`Up to ${String(PDF_LIMITS.bytes / 1e6)} MB. A file that already fits is not changed.`}
        accept={`application/pdf,.pdf,${ACCEPT}`}
        multiple={false}
        onFiles={(files) => {
          const [file] = files;
          if (file !== undefined) void run(() => handle(preset, file));
        }}
      />
      {busy && <p role="status">Working…</p>}
      {result?.ok === false && (
        <Problem
          message={result.message}
          onRetry={
            remedyFor(result.code) === 'again' && last !== null ? () => void run(last) : undefined
          }
        />
      )}
      {strong !== undefined && (
        <div className="flex flex-col items-start gap-3">
          <p className="leaf-sm border-2 border-foreground p-3 font-semibold">
            Strong compression redraws every page as a picture. Text can no longer be selected, and
            links and forms stop working.
          </p>
          <Button onClick={() => void run(() => shrinkPdf(preset, strong, 'strong'))}>
            Use Strong compression
          </Button>
        </div>
      )}
      {result?.ok === true && <Result made={result} checkYourself={preset.checkYourself} />}
      {small !== undefined && (
        <div className="flex flex-col items-start gap-3">
          <p className="leaf-sm border-2 border-foreground p-3 font-semibold">
            {unbroken(
              `This PDF is smaller than the ${String(preset.sizeKB?.min)} KB the form asks for. Chameleon can add empty filler inside the file to reach it. The pages stay the same.`,
            )}
          </p>
          <Button onClick={() => void run(() => pad(preset, small))}>Add filler</Button>
        </div>
      )}
    </>
  );
}

async function check(preset: Preset, file: File, extension: string): Promise<Outcome> {
  const name = `${preset.fileName ?? preset.id}.${extension}`;
  return {
    result: await ask('made', (modules) => ({
      type: 'preset-check',
      file,
      name,
      preset,
      modules,
    })),
    ...(extension === 'pdf' && file.size < byteRange(preset).min ? { small: file } : {}),
  };
}

/** Only when asked: the file is no longer the one that was given, even if it looks the same. */
async function pad(preset: Preset, file: File): Promise<Outcome> {
  const made = await firstFile({
    kind: 'pad',
    source: { file, name: file.name },
    ...byteRange(preset),
  });
  if (typeof made === 'string') return fail(made);
  const { result } = await check(preset, made, 'pdf');
  if (!result.ok) return { result };
  const note = 'Empty filler was added to reach the smallest size the form takes.';
  return { result: { ...result, warnings: [...result.warnings, note] } };
}

async function handle(preset: Preset, file: File): Promise<Outcome> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const { max } = byteRange(preset);
  if (isPdf(head)) {
    // Opening it first finds locked and damaged files, which an upload form couldn't read either.
    const info = await runPdf({ kind: 'info', source: { file, name: file.name } }).result;
    if (info === null) return fail('Cancelled.');
    if (!info.ok) {
      return fail(
        info.code === 'locked'
          ? 'This PDF is password-protected. Remove the password, then try again.'
          : info.message,
      );
    }
    return file.size <= max ? check(preset, file, 'pdf') : shrinkPdf(preset, file, 'light');
  }

  const format = detectFormat(head);
  if (format === null) return fail('That isn’t a PDF or a picture.');
  if (preset.formats.some((each) => each === format) && file.size <= max) {
    return check(preset, file, format);
  }
  if (preset.formats.includes('jpg')) return shrinkPicture(preset, file);

  const built = await firstFile({
    kind: 'build',
    sources: [{ file, name: file.name }],
    outputs: [{ name: `${preset.id}.pdf`, pages: [{ source: 0, page: 0, rotate: 0 }] }],
    layout: { size: 'fit', margin: 0 },
  });
  if (typeof built === 'string') return fail(built);
  return built.size <= max ? check(preset, built, 'pdf') : shrinkPdf(preset, built, 'light');
}

/** The one file a PDF job made, or why it couldn't. */
async function firstFile(job: PdfJob): Promise<File | string> {
  const done = await runPdf(job).result;
  if (done === null) return 'Cancelled.';
  if (!done.ok) return done.message;
  const [made] = done.files;
  return made === undefined ? 'Nothing was made.' : new File([made.blob], made.name);
}

async function shrinkPdf(preset: Preset, file: File, mode: 'light' | 'strong'): Promise<Outcome> {
  const { max } = byteRange(preset);
  const made = await firstFile({
    kind: 'compress',
    source: { file, name: file.name },
    mode,
    targetBytes: max,
  });
  const retry = mode === 'light' ? { strong: file } : {};
  if (typeof made === 'string') return { ...fail(made), ...retry };
  if (made.size > max) {
    return { ...fail(`Can’t get this PDF under ${String(preset.sizeKB?.max)} KB.`), ...retry };
  }
  return check(preset, made, 'pdf');
}

async function shrinkPicture(preset: Preset, file: File): Promise<Outcome> {
  const opened = await ask('opened', (modules) => ({
    type: 'preset-open',
    input: file,
    modules,
    limits: LIMITS,
  }));
  if (!opened.ok) return { result: opened };
  const crop = { x: 0, y: 0, width: opened.width, height: opened.height };
  return {
    result: await ask('made', (modules) => ({
      type: 'preset-make',
      input: file,
      preset,
      choice: { crop, size: null },
      modules,
      limits: LIMITS,
    })),
  };
}

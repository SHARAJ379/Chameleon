import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PRESETS } from '@/presets/index.ts';
import type { Preset } from '@/presets/types.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { ToolPage } from '../pdf/tool-page.tsx';
import { Make } from '../presets/preset-page.tsx';
import { Problem } from '../problem.tsx';
import { ShareButton } from '../share-button.tsx';
import { ratiosFor } from '../presets/crop.ts';
import { preparePresets } from '../presets/runner.ts';
import { SignatureMaker, type Signature } from './signature-maker.tsx';
import { askSignature } from './signature-worker.ts';
import { useEffect } from 'react';

const SIGNATURE_PRESETS = PRESETS.filter(
  (preset) => preset.document === 'signature' && !preset.formats.includes('pdf'),
);

export function SignatureMakerPage() {
  const [signature, setSignature] = useState<Signature | null>(null);
  // The exam step needs the picture converter, so it is loaded now rather than in the middle of the work.
  useEffect(() => {
    void preparePresets().catch(() => undefined);
  }, []);
  return (
    <ToolPage
      title="Signature maker"
      intro="Make a clean signature with a clear background, for PDFs or for an exam form."
    >
      <SignatureMaker signature={signature} onChange={setSignature} />
      {signature !== null && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <a href={signature.url} download="signature.png">
                <Download aria-hidden="true" /> Download the signature (PNG)
              </a>
            </Button>
            <ShareButton blob={signature.png} name="signature.png" />
          </div>
          <ForExam signature={signature} />
        </>
      )}
    </ToolPage>
  );
}

/** The shape a preset allows, as width over height. */
function shapeOf(preset: Preset): number {
  const { min, max } = ratiosFor(preset);
  const wanted = preset.cropRatio ?? (Number.isFinite(max) ? (min + max) / 2 : 3);
  if (!Number.isFinite(max)) return Math.max(min, wanted);
  // A little inside the limits, so rounding the pixels can't leave them.
  const inner = (max - min) * 0.02;
  return Math.min(max - inner, Math.max(min + inner, wanted));
}

function ForExam({ signature }: { signature: Signature }) {
  const [id, setId] = useState(SIGNATURE_PRESETS[0]?.id ?? '');
  const preset = SIGNATURE_PRESETS.find((each) => each.id === id);
  const [framed, setFramed] = useState<{ file: File; width: number; height: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (preset === undefined) return;
    let current = true;
    void askSignature({ op: 'white', image: signature.png, aspect: shapeOf(preset) }).then(
      (reply) => {
        if (!current) return;
        if (reply.ok) {
          setFramed({
            file: new File([reply.png], 'signature.png', { type: 'image/png' }),
            width: reply.width,
            height: reply.height,
          });
          setProblem(null);
        } else setProblem(reply.message);
      },
    );
    return () => {
      current = false;
      setFramed(null);
    };
  }, [preset, signature, tries]);

  const crop = useMemo(
    () => (framed === null ? null : { x: 0, y: 0, width: framed.width, height: framed.height }),
    [framed],
  );
  if (SIGNATURE_PRESETS.length === 0 || preset === undefined) return null;
  return (
    <section aria-label="Size it for an exam" className="flex flex-col gap-4">
      <h2 className="font-display text-2xl font-bold">Size it for an exam</h2>
      <p>
        Exam forms want a plain picture, not a clear background. This puts your signature on white,
        at the shape and size the exam asks for, then checks the result against its rules.
      </p>
      <label className="flex max-w-md flex-col gap-1 font-semibold">
        Which exam
        <select
          className="field"
          value={id}
          onChange={(event) => {
            setId(event.target.value);
          }}
        >
          {SIGNATURE_PRESETS.map((each) => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </select>
      </label>
      {problem !== null && (
        <Problem
          message={problem}
          onRetry={() => {
            setProblem(null);
            setTries(tries + 1);
          }}
        />
      )}
      {framed !== null && crop !== null && (
        <Make
          key={`${preset.id}-${String(framed.width)}`}
          preset={preset}
          file={framed.file}
          crop={crop}
        />
      )}
    </section>
  );
}

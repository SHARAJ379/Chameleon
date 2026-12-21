import { Lock } from 'lucide-react';
import { useState } from 'react';
import { ENCRYPTION } from '@/engine/pdf/encryption.ts';
import { MetadataChoice } from './metadata-choice.tsx';
import { RunBar } from './results.tsx';
import { SinglePdfTool } from './single.tsx';
import { source } from './use-files.ts';
import { useJob } from './use-job.ts';

export function ProtectPage() {
  const job = useJob();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [owner, setOwner] = useState('');
  const [printing, setPrinting] = useState(true);
  const [copying, setCopying] = useState(true);
  const [keepMetadata, setKeepMetadata] = useState(false);
  const mismatch = again !== '' && again !== password;

  return (
    <SinglePdfTool
      title="Protect a PDF"
      intro="Lock a PDF with a password. Anyone who wants to open it has to type that password."
      job={job}
    >
      {(file, ready) => (
        <>
          <p className="flex gap-2 font-semibold">
            <Lock className="size-5 shrink-0 translate-y-0.5" aria-hidden="true" />
            Encryption used: {ENCRYPTION}
          </p>
          <div className="grid gap-6 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-semibold">
              Password to open the PDF
              <input
                type="password"
                autoComplete="new-password"
                className="field"
                value={password}
                onChange={(event) => {
                  job.reset();
                  setPassword(event.target.value);
                }}
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Type it again
              <input
                type="password"
                autoComplete="new-password"
                aria-invalid={mismatch}
                aria-describedby={mismatch ? 'mismatch' : undefined}
                className="field"
                value={again}
                onChange={(event) => {
                  job.reset();
                  setAgain(event.target.value);
                }}
              />
              {mismatch && (
                <span id="mismatch" role="alert" className="text-sm">
                  The two passwords are different.
                </span>
              )}
            </label>
          </div>
          <details className="flex flex-col gap-3">
            <summary className="focus-ring cursor-pointer font-semibold">More choices</summary>
            <div className="mt-3 flex max-w-xl flex-col gap-4">
              <label className="flex flex-col gap-1 font-semibold">
                A second password, for changing the limits (optional)
                <input
                  type="password"
                  autoComplete="new-password"
                  className="field"
                  value={owner}
                  onChange={(event) => {
                    job.reset();
                    setOwner(event.target.value);
                  }}
                />
                <span className="text-sm font-normal text-muted-foreground">
                  Left empty, a random one is used that nobody knows.
                </span>
              </label>
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  className="focus-ring size-6 accent-skin-ink"
                  checked={printing}
                  onChange={(event) => {
                    job.reset();
                    setPrinting(event.target.checked);
                  }}
                />
                Allow printing
              </label>
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  className="focus-ring size-6 accent-skin-ink"
                  checked={copying}
                  onChange={(event) => {
                    job.reset();
                    setCopying(event.target.checked);
                  }}
                />
                Allow copying text
              </label>
            </div>
          </details>
          <div className="leaf-sm flex flex-col gap-2 border-2 border-foreground p-3 text-sm font-semibold">
            <p>
              If you forget the password, nobody can open the file again, not even Chameleon. There
              is no way to get it back.
            </p>
            <p>
              The printing and copying choices are requests. Some programs ignore them. The password
              is what protects the file.
            </p>
            <p>
              Saving the PDF again makes any digital signature in it invalid. The lock does not
              change that.
            </p>
          </div>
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
            label="Protect the PDF"
            disabled={!ready || password === '' || password !== again}
            onRun={() =>
              void job.start({
                kind: 'protect',
                source: source(file),
                password,
                ownerPassword: owner,
                allowPrinting: printing,
                allowCopying: copying,
                keepMetadata,
              })
            }
          />
        </>
      )}
    </SinglePdfTool>
  );
}

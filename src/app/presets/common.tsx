import { CircleCheck, CircleMinus, CircleX, ExternalLink, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Made } from '@/engine/preset/types.ts';
import { differsInSize, passes, type Check } from '@/presets/validate.ts';
import { REPO_URL } from '../links.ts';
import { SaveLink } from '../save-link.tsx';
import { formatBytes, unbroken } from '../units.ts';

export function CycleNote() {
  return (
    <p className="leaf-sm flex gap-2 border-2 border-foreground p-3 font-semibold">
      <TriangleAlert className="size-5 shrink-0 translate-y-0.5" aria-hidden="true" />
      Requirements change every cycle. Always confirm with the official notification.
    </p>
  );
}

const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

export function Verified({
  source,
  lastVerified,
}: {
  source: { title: string; url: string };
  lastVerified: string;
}) {
  return (
    <p className="text-sm">
      Last verified <time dateTime={lastVerified}>{day.format(new Date(lastVerified))}</time>.{' '}
      <a
        href={source.url}
        target="_blank"
        rel="noreferrer"
        className="focus-ring inline-flex items-center gap-1 underline"
      >
        Source: {source.title}
        <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
      </a>
    </p>
  );
}

/** Opens the preset request form with what is known already filled in. */
export function ReportLink({ name, url }: { name: string; url: string }) {
  const query = new URLSearchParams({
    template: 'preset_request.yml',
    title: `Outdated preset: ${name}`,
    form: name,
    source: url,
  });
  return (
    <a
      className="focus-ring self-start text-sm underline"
      href={`${REPO_URL}/issues/new?${query.toString()}`}
      target="_blank"
      rel="noreferrer"
    >
      Report outdated preset
    </a>
  );
}

/** An address for showing or downloading a blob, released when no longer needed. */
export function useUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (blob === null) return;
    const next = URL.createObjectURL(blob);
    // The address is made here, not while rendering, so that its release below always matches it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl({ blob, url: next });
    return () => {
      URL.revokeObjectURL(next);
    };
  }, [blob]);
  return url?.blob === blob ? url.url : null;
}

const STATUS = {
  pass: { Icon: CircleCheck, word: 'Pass' },
  fail: { Icon: CircleX, word: 'Fail' },
  warn: { Icon: TriangleAlert, word: 'Differs from preferred' },
  none: { Icon: CircleMinus, word: 'No rule given' },
  unknown: { Icon: CircleMinus, word: 'Not checked' },
} satisfies Record<Check['status'], unknown>;

export function Warnings({ warnings }: { warnings: readonly string[] }) {
  return warnings.map((warning) => (
    <p key={warning} className="flex gap-2 text-sm">
      <TriangleAlert className="size-4 shrink-0 translate-y-0.5" aria-hidden="true" />
      {unbroken(warning)}
    </p>
  ));
}

function headline(checks: readonly Check[], resized: boolean): string {
  if (checks.some(({ status }) => status === 'fail')) return 'Does not meet the requirements';
  if (!passes(checks)) return 'Some requirements couldn’t be checked';
  return resized ? 'Dimensions differ from the preset' : 'Meets the checked requirements';
}

export function Result({ made, checkYourself }: { made: Made; checkYourself: readonly string[] }) {
  const url = useUrl(made.blob);
  const ok = passes(made.checks);
  const resized = differsInSize(made.checks);
  const isPicture = made.blob.type.startsWith('image/');
  return (
    <section aria-label="Result" className="leaf-sm flex flex-col gap-4 border border-border p-4">
      <p role="status" className="font-display text-2xl font-bold">
        {headline(made.checks, resized)}
      </p>
      <ul aria-label="Checklist" className="flex flex-col gap-2">
        {made.checks.map(({ label, status, actual, wanted }) => {
          const { Icon, word } = STATUS[status];
          return (
            <li key={label} data-status={status} className="flex gap-2">
              <Icon className="size-5 shrink-0 translate-y-0.5" aria-hidden="true" />
              <span>
                <b>
                  {label}: {word}.
                </b>{' '}
                {actual !== null && unbroken(actual)}{' '}
                {wanted !== null && (
                  <span className="text-muted-foreground">(rule: {unbroken(wanted)})</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {checkYourself.length > 0 && (
        <div>
          <p className="font-semibold">Check these yourself. Software can’t judge them:</p>
          <ul className="list-disc pl-6">
            {checkYourself.map((rule) => (
              <li key={rule}>{unbroken(rule)}</li>
            ))}
          </ul>
        </div>
      )}
      {made.checks.some(({ label }) => label === 'File name') && (
        <p className="text-sm">
          The form rejects other file names. If you already have a file called {made.name}, your
          browser adds a number to this one: rename it back before uploading.
        </p>
      )}
      <Warnings warnings={made.warnings} />
      {url !== null && (
        <>
          {isPicture && (
            <img src={url} alt="The new file" className="max-h-72 max-w-full self-start border" />
          )}
          <SaveLink
            url={url}
            blob={made.blob}
            name={made.name}
            label={ok ? 'Download' : 'Download anyway'}
            variant={ok && !resized ? 'default' : 'ghost'}
          />
          <p className="text-sm text-muted-foreground">{formatBytes(made.blob.size)}</p>
        </>
      )}
    </section>
  );
}

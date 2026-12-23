import { lazy, Suspense } from 'react';
import { DropPanel } from './converter/drop-panel.tsx';
import { PrivacyPanel } from './privacy-panel.tsx';
import { Workbench } from './converter/workbench.tsx';
import { OfflineBadge } from './offline-badge.tsx';
import { part } from './part.ts';

const More = lazy(() => part(import('./home/more.tsx')).then((m) => ({ default: m.More })));

export function HomePage() {
  return (
    <>
      <div className="grid items-end gap-x-12 gap-y-6 pt-6 pb-8 sm:pt-10 sm:pb-12 lg:grid-cols-[1fr_auto]">
        <h1 className="max-w-[14ch] text-[clamp(2.75rem,7vw,6.25rem)] leading-[0.92] tracking-[-0.035em]">
          Convert your files without uploading them.
        </h1>
        <div className="max-w-[34ch] text-lg leading-snug lg:pb-2">
          <p>Your files never leave your device. No signup, no uploads, no tracking.</p>
          <OfflineBadge />
        </div>
      </div>
      <DropPanel />
      <Workbench />
      <div className="mt-10">
        <PrivacyPanel />
      </div>
      {/* A screenful of room keeps the footer out of sight until the rest arrives. */}
      <Suspense fallback={<div className="min-h-dvh" />}>
        <More />
      </Suspense>
    </>
  );
}

import { lazy, Suspense } from 'react';
import { DropPanel } from './converter/drop-panel.tsx';
import { FileTree } from './converter/file-tree.tsx';
import { PipStage } from './converter/pip-stage.tsx';
import { PrivacyPanel } from './privacy-panel.tsx';
import { Workbench } from './converter/workbench.tsx';
import { OfflineBadge } from './offline-badge.tsx';
import { part } from './part.ts';

const More = lazy(() => part(import('./home/more.tsx')).then((m) => ({ default: m.More })));

export function HomePage() {
  return (
    <>
      <div className="relative grid gap-x-12 pt-6 sm:pt-10 lg:grid-cols-[1fr_auto]">
        <FileTree />
        <div className="lg:pb-12">
          <h1 className="max-w-[14ch] text-[clamp(2.75rem,7vw,6.25rem)] leading-[0.92] tracking-[-0.035em]">
            Convert your files without uploading them.
          </h1>
        </div>
        {/* Pip has a place of its own, so it can't cover anything, and holds the panel's top edge. */}
        <div className="flex max-w-[34ch] flex-col justify-between gap-x-4 max-lg:max-w-none max-lg:flex-row max-lg:items-end">
          <div className="pt-6 text-lg leading-snug max-lg:max-w-[34ch] max-lg:self-center lg:pt-2">
            <p>Your files never leave your device. No signup, no uploads, no tracking.</p>
            <OfflineBadge />
          </div>
          <PipStage />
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

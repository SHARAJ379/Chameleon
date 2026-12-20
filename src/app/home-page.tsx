import { DropPanel } from './converter/drop-panel.tsx';
import { PrivacyPanel } from './privacy-panel.tsx';
import { Workbench } from './converter/workbench.tsx';
import { OfflineBadge } from './offline-badge.tsx';

export function HomePage() {
  return (
    <>
      <div className="grid items-end gap-x-12 gap-y-6 pt-6 pb-8 sm:pt-10 sm:pb-12 lg:grid-cols-[1fr_auto]">
        <h1 className="max-w-[11ch] text-[clamp(3rem,8.6vw,7.75rem)] leading-[0.9] tracking-[-0.035em]">
          Change any file into anything.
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
    </>
  );
}

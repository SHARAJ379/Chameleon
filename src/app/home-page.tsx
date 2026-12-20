import { CloudOff } from 'lucide-react';
import { SKINS, useAppearance } from '@/ui/appearance.ts';
import { Mascot } from '@/ui/mascot/mascot.tsx';
import { useOffline } from './offline.ts';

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
      <FormatPanel />
    </>
  );
}

function OfflineBadge() {
  const ready = useOffline((state) => state.ready);
  return (
    <p role="status" className="mt-3 flex min-h-7 items-center gap-2 font-semibold text-skin-ink">
      {ready && (
        <>
          <CloudOff className="size-5" aria-hidden="true" /> Works offline
        </>
      )}
    </p>
  );
}

function FormatPanel() {
  const skin = useAppearance((state) => state.skin);
  const setSkin = useAppearance((state) => state.setSkin);
  return (
    <section className="leaf-lg relative overflow-hidden bg-primary text-on-skin lg:min-h-[30rem]">
      <div className="relative z-1 p-7 pb-0 sm:p-12 sm:pb-0 lg:max-w-136 lg:p-16">
        <h2 className="text-3xl leading-none sm:text-4xl">Pick a format. Watch it blend in.</h2>
        <fieldset className="mt-7 grid grid-cols-2 gap-3 sm:flex">
          <legend className="sr-only">Output format</legend>
          {SKINS.map(({ id, label }) => (
            <label key={id} className="format-chip">
              <input
                type="radio"
                name="format"
                className="sr-only"
                checked={skin === id}
                onChange={() => {
                  setSkin(id);
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <p className="mt-7 max-w-[38ch] leading-snug">
          The converter isn&rsquo;t here yet. Images come first, and this panel is where
          you&rsquo;ll drop them.
        </p>
      </div>
      <Mascot
        longBranch
        className="camouflage ml-[1%] w-[102%] overflow-visible sm:ml-[18%] sm:w-[78%] lg:absolute lg:right-[3%] lg:bottom-0 lg:m-0 lg:w-[48%] xl:right-[6%] xl:w-[52%]"
      />
    </section>
  );
}

import { Archive } from 'lucide-react';
import { useState } from 'react';
import { OUTPUTS } from '@/engine/registry.ts';
import { useAppearance } from '@/ui/appearance.ts';
import { useFlash } from '@/ui/announce.tsx';
import { cn } from '@/lib/cn.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { FileCard } from './file-card.tsx';
import { Options } from './options.tsx';
import { PipResult } from './pip-stage.tsx';
import { isWorthTrying, whyStuck } from './retry.ts';
import { useConverter } from './store.ts';

/** Options and files, once there is something to convert. */
export function Workbench() {
  const items = useConverter((state) => state.items);
  const busy = useConverter((state) => state.busy);
  const loading = useConverter((state) => state.loading > 0);
  const convert = useConverter((state) => state.convert);
  const cancel = useConverter((state) => state.cancel);
  const clear = useConverter((state) => state.clear);
  const format = useAppearance((state) => state.skin);
  if (items.length === 0) return null;

  const done = items.filter((item) => item.status === 'done').length;
  const left = items.filter(isWorthTrying).length;
  const stuck = busy ? null : whyStuck(items);

  return (
    <section aria-labelledby="files-heading" className="mt-10 flex flex-col gap-6">
      <h2 id="files-heading" className="text-3xl sm:text-4xl">
        Your files
      </h2>
      <Options />
      <div className="flex flex-wrap items-center gap-3">
        {busy ? (
          <Button
            onClick={() => {
              cancel();
            }}
          >
            Cancel all
          </Button>
        ) : (
          <Button
            disabled={left === 0}
            loading={loading && left > 0}
            aria-describedby={stuck === null ? undefined : 'stuck'}
            onClick={() => void convert()}
          >
            {left === 0
              ? stuck === null
                ? 'All converted'
                : 'Nothing left to convert'
              : loading
                ? 'Getting ready'
                : `Convert ${String(left)} ${left === 1 ? 'file' : 'files'} to ${OUTPUTS[format].label}`}
          </Button>
        )}
        {done > 1 && <ZipButton />}
        <Button variant="ghost" onClick={clear}>
          Clear all
        </Button>
        <div role="status" className="max-w-[60ch] text-sm">
          <p className="text-muted-foreground">
            {done} of {items.length} converted
          </p>
          {stuck !== null && (
            <p id="stuck" className="font-semibold">
              {stuck}
            </p>
          )}
        </div>
        <PipResult />
      </div>
      <ul className={cn('grid gap-3', items.length > 1 && 'lg:grid-cols-2')}>
        {items.map((item) => (
          <FileCard key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
}

function ZipButton() {
  const zip = useConverter((state) => state.zip);
  const [packing, setPacking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, flash] = useFlash();

  const download = async () => {
    setPacking(true);
    setFailed(false);
    try {
      const url = URL.createObjectURL(await zip());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'chameleon.zip';
      link.click();
      // The download reads the address after the click returns.
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 60_000);
      flash('ZIP ready');
    } catch {
      setFailed(true);
    } finally {
      setPacking(false);
    }
  };

  return (
    <>
      <Button variant="ghost" loading={packing} success={saved} onClick={() => void download()}>
        <Archive aria-hidden="true" /> Download all as ZIP
      </Button>
      {failed && (
        <p role="alert" className="text-sm font-semibold">
          The ZIP couldn’t be made. Download the files one at a time.
        </p>
      )}
    </>
  );
}

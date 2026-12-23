import { Archive } from 'lucide-react';
import { useRef, useState } from 'react';
import { useFlash } from '@/ui/announce.tsx';
import { cn } from '@/lib/cn.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { UpdateMessage } from '../update-message.tsx';
import { ConvertBar } from './convert-bar.tsx';
import { FileCard } from './file-card.tsx';
import { Options } from './options.tsx';
import { PipResult } from './pip-stage.tsx';
import { glideTo } from './glide.ts';
import { isWorthTrying, whyStuck } from './retry.ts';
import { useConverter } from './store.ts';

/** What a file needs below it to grow into, once it is done and gets its buttons. */
const ROOM = 144;

/** Options and files, once there is something to convert. */
export function Workbench() {
  const items = useConverter((state) => state.items);
  const busy = useConverter((state) => state.busy);
  const clear = useConverter((state) => state.clear);
  const settings = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  if (items.length === 0) return null;
  const stuck = busy ? null : whyStuck(items);

  // From the settings to the first file that will change. The page only moves when the button is
  // pressed, never when a file is done, because by then the person may be reading elsewhere.
  const showNext = () => {
    const next = list.current?.children[items.findIndex(isWorthTrying)];
    if (next !== undefined) glideTo(next, ROOM);
  };

  return (
    <section aria-labelledby="files-heading" className="mt-10">
      <h2 id="files-heading" className="mb-4 text-3xl sm:text-4xl">
        Your files
      </h2>
      <div ref={settings}>
        <Options />
        <ConvertBar settings={settings} onConvert={showNext} />
      </div>
      <div className="after-convert-bar mb-6">
        <div role="status">
          {stuck !== null && (
            <p id="stuck" className="max-w-[60ch] pb-3 text-sm font-semibold">
              {stuck}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="ghost" onClick={clear}>
            Clear all
          </Button>
          {items.filter((item) => item.status === 'done').length > 1 && <ZipButton />}
          <PipResult />
        </div>
      </div>
      <ul ref={list} className={cn('grid gap-3', items.length > 1 && 'lg:grid-cols-2')}>
        {items.map((item) => (
          <FileCard key={item.id} item={item} />
        ))}
      </ul>
      {/* In the page, because at the bottom edge of the screen it would cover the Convert button. */}
      <div role="status" className="mt-6 flex empty:mt-0">
        <UpdateMessage note="Reloading clears these files." />
      </div>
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

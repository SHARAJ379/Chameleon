import { Copy, X } from 'lucide-react';
import { useState } from 'react';
import { useFlash } from '@/ui/announce.tsx';
import { Button } from '@/ui/primitives/button.tsx';
import { IN_APP, useNote } from './in-app.ts';

/** Above the header, in the page, so that it covers nothing. */
export function InAppNote() {
  const { closed, close } = useNote();
  const [copied, flash] = useFlash();
  const [byHand, setByHand] = useState(false);
  if (!IN_APP || closed) return null;
  // Without what the other app may have added to the address.
  const link = location.origin + location.pathname;

  return (
    <aside
      aria-label="Downloads in this browser"
      className="leaf-sm mt-3 flex items-start gap-2 border-2 border-foreground py-2 pr-1 pl-4"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 py-1">
        <p className="font-semibold">Can’t download here? Open this page in Chrome or Safari.</p>
        <Button
          variant="secondary"
          success={copied}
          onClick={() => {
            void copy(link).then((done) => {
              setByHand(!done);
              if (done) flash('Link copied');
            });
          }}
        >
          <Copy aria-hidden="true" /> Copy link
        </Button>
        {byHand && (
          <p role="alert" className="w-full text-sm wrap-anywhere">
            This app doesn’t allow copying. Type this address: <b className="select-all">{link}</b>
          </p>
        )}
      </div>
      <Button variant="ghost" size="icon" aria-label="Close this message" onClick={close}>
        <X />
      </Button>
    </aside>
  );
}

/** Whether it worked. The browsers inside apps often refuse the first way, and some both. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true;
    field.className = 'sr-only';
    const focused = document.activeElement;
    document.body.append(field);
    field.select();
    // Old, but there is nothing newer for a browser that refuses the clipboard.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const done = document.execCommand('copy');
    field.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    return done;
  }
}

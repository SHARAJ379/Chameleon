import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/primitives/button.tsx';

interface CompareDialogProps {
  name: string;
  before: string;
  after: string;
  onClose: () => void;
}

/** The original and the result on top of each other, split where the slider is. */
export function CompareDialog({ name, before, after, onClose }: CompareDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [split, setSplit] = useState(50);

  // A native modal dialog traps focus, closes on Escape and gives focus back afterwards.
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={`Compare ${name}`}
      onClose={onClose}
      className="leaf-sm m-auto w-[min(64rem,calc(100vw-2rem-env(safe-area-inset-left)-env(safe-area-inset-right)))] border border-border bg-background p-4 text-foreground backdrop:bg-black/70 sm:p-6"
    >
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="min-w-0 truncate text-2xl">{name}</h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </Button>
      </div>
      <div className="relative h-[55dvh] overflow-hidden bg-muted">
        <img src={after} alt="Converted" className="absolute inset-0 size-full object-contain" />
        <div
          className="absolute inset-0 bg-muted"
          style={{ clipPath: `inset(0 ${String(100 - split)}% 0 0)` }}
        >
          <img src={before} alt="Original" className="size-full object-contain" />
        </div>
        <div
          aria-hidden="true"
          className="absolute inset-y-0 w-0.5 bg-foreground"
          style={{ left: `${String(split)}%` }}
        />
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        aria-label="How much of the original to show"
        className="focus-ring mt-3 h-8 w-full accent-skin-ink"
        onChange={(event) => {
          setSplit(event.target.valueAsNumber);
        }}
      />
      <p className="flex justify-between text-sm font-semibold">
        <span>Original</span>
        <span>Converted</span>
      </p>
    </dialog>
  );
}

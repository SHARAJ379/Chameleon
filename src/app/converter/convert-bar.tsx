import type { RefObject } from 'react';
import { OUTPUTS } from '@/engine/registry.ts';
import { useAppearance } from '@/ui/appearance.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { isWorthTrying, whyStuck } from './retry.ts';
import { useConverter } from './store.ts';
import { useTyping } from './use-typing.ts';

interface ConvertBarProps {
  /** What the bar comes after, and stays on the screen with. */
  settings: RefObject<HTMLElement | null>;
  onConvert: () => void;
}

/** Convert, and how far it got. It stays at the bottom edge while the settings are on the screen. */
export function ConvertBar({ settings, onConvert }: ConvertBarProps) {
  const items = useConverter((state) => state.items);
  const busy = useConverter((state) => state.busy);
  const loading = useConverter((state) => state.loading > 0);
  const convert = useConverter((state) => state.convert);
  const cancel = useConverter((state) => state.cancel);
  const format = useAppearance((state) => state.skin);
  const typing = useTyping(settings);

  const done = items.filter((item) => item.status === 'done').length;
  const left = items.filter(isWorthTrying).length;
  const isRetry = items.every((item) => !isWorthTrying(item) || item.status === 'failed');
  const stuck = !busy && whyStuck(items) !== null;

  return (
    <div className="convert-bar" data-typing={typing || undefined}>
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
          aria-describedby={stuck ? 'stuck' : undefined}
          onClick={() => {
            onConvert();
            void convert();
          }}
        >
          {left === 0
            ? stuck
              ? 'Nothing left to convert'
              : 'All converted'
            : loading
              ? 'Getting ready'
              : isRetry
                ? 'Try again'
                : `Convert ${String(left)} ${left === 1 ? 'file' : 'files'} to ${OUTPUTS[format].label}`}
        </Button>
      )}
      <p role="status" className="min-w-0 flex-1 text-sm leading-tight text-muted-foreground">
        {done} of {items.length} converted
      </p>
    </div>
  );
}

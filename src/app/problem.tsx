import { Button } from '@/ui/primitives/button.tsx';
import { unbroken } from './units.ts';

/** What went wrong, with a way to go on when doing the same thing again could work. */
export function Problem({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="font-semibold">
        {unbroken(message)}
      </p>
      {onRetry !== undefined && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

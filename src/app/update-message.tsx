import { cn } from '@/lib/cn.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { useOffline } from './offline.ts';

/** Offers the new version once there is one. Its place on the page belongs to whoever shows it. */
export function UpdateMessage({ note, className }: { note?: string; className?: string }) {
  const updateWaiting = useOffline((state) => state.updateWaiting);
  const update = useOffline((state) => state.update);
  if (!updateWaiting) return null;
  return (
    <p
      className={cn(
        'leaf-sm flex items-center gap-4 border border-border bg-background py-2 pr-2 pl-5',
        className,
      )}
    >
      A new version is ready.{note !== undefined && ` ${note}`}
      <Button onClick={update}>Reload</Button>
    </p>
  );
}

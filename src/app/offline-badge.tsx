import { CloudOff } from 'lucide-react';
import { useOffline } from './offline.ts';

export function OfflineBadge() {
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

import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useActivity } from './activity.ts';

interface Seen {
  url: string;
  start: number;
}

let requests: readonly Seen[] = [];
const listeners = new Set<() => void>();

// `buffered` includes everything requested before this ran.
new PerformanceObserver((list) => {
  requests = [...requests, ...list.getEntries().map((e) => ({ url: e.name, start: e.startTime }))];
  for (const listener of listeners) listener();
}).observe({ type: 'resource', buffered: true });

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Blob addresses are files already on this device, not requests. */
const isNetwork = ({ url }: Seen) => /^(https?|wss?):/.test(url);

export function PrivacyPanel() {
  const all = useSyncExternalStore(subscribe, () => requests).filter(isNetwork);
  const runs = useActivity((state) => state.runs);
  const outside = all.filter(({ url }) => new URL(url).origin !== location.origin);
  const during = all.filter(({ start }) =>
    runs.some((run) => start >= run.start && start <= (run.end ?? Infinity)),
  );
  const isClean = outside.length === 0;
  const Icon = isClean ? ShieldCheck : ShieldAlert;

  return (
    <section
      aria-labelledby="privacy-heading"
      className="leaf-sm flex flex-col gap-4 bg-muted p-6 sm:flex-row sm:items-center sm:gap-8"
    >
      <Icon className="size-10 shrink-0 text-skin-ink" aria-hidden="true" />
      <div>
        <h2 id="privacy-heading" className="text-3xl leading-none">
          {isClean ? '0\u00a0bytes uploaded' : 'Something contacted another server'}
        </h2>
        <p className="mt-2 max-w-[68ch] text-sm text-muted-foreground">
          From your browser’s own list of what this page requested: <b>{outside.length}</b> requests
          to other servers, and <b>{during.length}</b> requests of any kind while working on files.
          You can check it yourself in the Network tab of your browser’s developer tools.
        </p>
      </div>
    </section>
  );
}

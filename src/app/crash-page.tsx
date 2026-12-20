import { useRouteError } from 'react-router';
import { Button } from '@/ui/primitives/button.tsx';
import { REPO_URL } from './links.ts';

export function CrashPage() {
  const error = useRouteError();
  const detail = error instanceof Error ? error.message : String(error);
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-8 sm:py-28">
      <h1 className="text-5xl leading-[0.95] sm:text-7xl">Something broke on this page.</h1>
      <p className="mt-6 text-lg">
        Nothing was sent anywhere, and the files on your device are unchanged. Reload to start
        again.
      </p>
      <p className="mt-4 text-muted-foreground">Details: {detail}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button
          onClick={() => {
            location.reload();
          }}
        >
          Reload
        </Button>
        <Button asChild variant="ghost">
          <a href={`${REPO_URL}/issues/new/choose`}>Report it on GitHub</a>
        </Button>
      </div>
    </main>
  );
}

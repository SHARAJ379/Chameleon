import { Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/ui/primitives/button.tsx';
import { IN_APP } from './in-app.ts';

/**
 * Beside Download in the browsers inside apps, if they can share this kind of file. It opens the
 * phone's own share menu, where a file can be saved or sent on.
 */
export function ShareButton({ blob, name }: { blob: Blob; name: string }) {
  const [failed, setFailed] = useState(false);
  const data = useMemo(() => {
    if (!IN_APP || !('canShare' in navigator)) return null;
    const files = [new File([blob], name, { type: blob.type })];
    return navigator.canShare({ files }) ? { files } : null;
  }, [blob, name]);
  if (data === null) return null;

  const share = async () => {
    setFailed(false);
    try {
      await navigator.share(data);
    } catch (error) {
      // Closing the menu again is no problem.
      setFailed(!(error instanceof DOMException && error.name === 'AbortError'));
    }
  };

  return (
    <>
      <Button variant="secondary" aria-label={`Share ${name}`} onClick={() => void share()}>
        <Share2 aria-hidden="true" /> Share
      </Button>
      {failed && (
        <p role="alert" className="text-sm font-semibold">
          This app couldn’t share the file. Open this page in Chrome or Safari.
        </p>
      )}
    </>
  );
}

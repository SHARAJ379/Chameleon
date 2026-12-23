import { FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/primitives/button.tsx';
import { unbroken } from '../units.ts';
import { PDF_LIMITS } from './runner.ts';

interface DropProps {
  title: string;
  accept: string;
  multiple: boolean;
  /** Replaces the line about PDF limits. */
  note?: string;
  onFiles: (files: Iterable<File>) => void;
}

export function Drop({ title, accept, multiple, note, onFiles }: DropProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  // Files can be dropped anywhere on the page, and never open in the tab instead.
  useEffect(() => {
    const onDrag = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      setOver(true);
    };
    const onLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setOver(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      setOver(false);
      onFiles(event.dataTransfer.files);
    };
    window.addEventListener('dragover', onDrag);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDrag);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [onFiles]);

  return (
    <div
      data-over={over}
      className="drop-panel leaf-lg flex flex-col items-start gap-4 bg-primary p-7 text-on-skin sm:p-12"
    >
      <h2 className="text-3xl leading-none sm:text-5xl">{title}</h2>
      <Button variant="ink" size="lg" onClick={() => input.current?.click()}>
        <FolderOpen aria-hidden="true" /> Choose {multiple ? 'files' : 'a file'}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        data-testid="file-input"
        onChange={(event) => {
          onFiles(event.target.files ?? []);
          event.target.value = '';
        }}
      />
      <p>
        {unbroken(
          note ??
            `PDFs up to ${String(PDF_LIMITS.bytes / 1e6)} MB and ${String(PDF_LIMITS.pages)} pages.`,
        )}
      </p>
    </div>
  );
}

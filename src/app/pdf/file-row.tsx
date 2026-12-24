import { FileImage, FileText, Lock, TriangleAlert, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/ui/primitives/button.tsx';
import { formatBytes, unbroken } from '../units.ts';
import type { PdfFile } from './use-files.ts';

interface FileRowProps {
  file: PdfFile;
  onRemove: () => void;
  onUnlock: (password: string) => void;
  onRetry: () => void;
  handle?: ReactNode;
}

export function FileRow({ file, onRemove, onUnlock, onRetry, handle }: FileRowProps) {
  const Icon = file.status === 'locked' ? Lock : file.isPdf ? FileText : FileImage;
  return (
    <div className="leaf-sm flex items-start gap-3 border border-border bg-background p-3">
      {handle}
      <Icon className="mt-2 size-6 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{file.name}</p>
        <p className="text-sm text-muted-foreground">
          {formatBytes(file.file.size)}
          {file.status === 'ready' && file.isPdf
            ? unbroken(`, ${String(file.pages)} ${file.pages === 1 ? 'page' : 'pages'}`)
            : ''}
          {file.status === 'checking' ? ', opening' : ''}
        </p>
        {(file.status === 'error' || file.status === 'locked') && (
          <p role="alert" className="mt-1 flex gap-2 text-sm font-semibold">
            <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
            {unbroken(file.message)}
          </p>
        )}
        {file.status === 'error' && file.again && (
          <Button className="mt-2" onClick={onRetry}>
            Try again
          </Button>
        )}
        {file.status === 'locked' && <Unlock name={file.name} onUnlock={onUnlock} />}
      </div>
      <Button variant="ghost" size="icon" aria-label={`Remove ${file.name}`} onClick={onRemove}>
        <X />
      </Button>
    </div>
  );
}

function Unlock({ name, onUnlock }: { name: string; onUnlock: (password: string) => void }) {
  const [password, setPassword] = useState('');
  const id = useId();
  // Not a <form>: the security policy forbids submitting one.
  const submit = () => {
    if (password !== '') onUnlock(password);
  };
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <div>
        <label htmlFor={id} className="block text-sm font-semibold">
          Password for {name}
        </label>
        <input
          id={id}
          type="password"
          autoComplete="off"
          className="field"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit();
          }}
        />
      </div>
      <Button onClick={submit}>Unlock</Button>
    </div>
  );
}

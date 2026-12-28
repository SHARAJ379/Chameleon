import { Columns2, Download, ImageIcon, TriangleAlert, X } from 'lucide-react';
import { memo, useState } from 'react';
import { INPUT_LABELS, OUTPUTS } from '@/engine/registry.ts';
import { Button } from '@/ui/primitives/button.tsx';
import { CompareDialog } from './compare-dialog.tsx';
import { ShareButton } from '../share-button.tsx';
import { Working } from './working.tsx';
import { formatBytes, formatDimensions, unbroken } from '../units.ts';
import { useConverter, type Item } from './store.ts';

/** Drawn again only when its own file changes, however many others there are. */
export const FileCard = memo(function FileCard({ item }: { item: Item }) {
  const remove = useConverter((state) => state.remove);
  const cancel = useConverter((state) => state.cancel);
  const [comparing, setComparing] = useState(false);
  const { file } = item;
  const done = item.status === 'done' ? item : null;

  return (
    <li className="leaf-sm flex gap-4 border border-border p-3 sm:p-4" aria-label={file.name}>
      <Thumbnail src={done?.url ?? item.inputUrl} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{done?.name ?? file.name}</p>
        <p className="text-sm text-muted-foreground">
          {item.format === null ? '' : `${INPUT_LABELS[item.format]}, `}
          {formatBytes(file.size)}
          {done !== null && (
            <>
              {' → '}
              <b className="text-foreground">
                {OUTPUTS[done.result.format].label}, {formatBytes(done.result.blob.size)}
              </b>
              {`, ${change(file.size, done.result.blob.size)}, ${formatDimensions(done.result.width, done.result.height)}`}
            </>
          )}
        </p>

        {item.status === 'waiting' && <p className="text-sm">Waiting</p>}
        {item.status === 'working' && <Working name={file.name} stage={item.stage} />}
        {item.status === 'failed' && (
          <p role="alert" className="mt-1 flex gap-2 text-sm font-semibold">
            <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
            {unbroken(item.message)}
          </p>
        )}
        {done?.result.warnings.map((warning) => (
          <p key={warning} className="mt-1 flex gap-2 text-sm">
            <TriangleAlert className="size-4 shrink-0 translate-y-0.5" aria-hidden="true" />
            {unbroken(warning)}
          </p>
        ))}

        <div className="mt-3 flex flex-wrap gap-2">
          {done !== null && (
            <>
              <Button asChild>
                <a href={done.url} download={done.name}>
                  <Download aria-hidden="true" /> Download
                </a>
              </Button>
              <ShareButton blob={done.result.blob} name={done.name} />
              <Button
                variant="ghost"
                onClick={() => {
                  setComparing(true);
                }}
              >
                <Columns2 aria-hidden="true" /> Compare
              </Button>
            </>
          )}
          {(item.status === 'working' || item.status === 'waiting') && (
            <Button
              variant="ghost"
              onClick={() => {
                cancel(item.id);
              }}
            >
              Cancel
            </Button>
          )}
        </div>
      </div>

      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${file.name}`}
        onClick={() => {
          remove(item.id);
        }}
      >
        <X />
      </Button>

      {comparing && done !== null && (
        <CompareDialog
          name={done.name}
          before={done.previewUrl ?? done.inputUrl}
          after={done.url}
          onClose={() => {
            setComparing(false);
          }}
        />
      )}
    </li>
  );
});

/** Not every browser can show every input, such as HEIC, so a picture icon stands in. */
function Thumbnail({ src }: { src: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className="leaf-sm flex size-16 shrink-0 items-center justify-center overflow-hidden bg-muted sm:size-24">
      {broken === src ? (
        <ImageIcon className="size-8" aria-hidden="true" />
      ) : (
        <img
          src={src}
          alt=""
          className="size-full object-cover"
          onError={() => {
            setBroken(src);
          }}
        />
      )}
    </div>
  );
}

function change(before: number, after: number): string {
  const percent = Math.round((1 - after / before) * 100);
  if (percent === 0) return 'the same size';
  return percent > 0 ? `${String(percent)}% smaller` : `${String(-percent)}% larger`;
}

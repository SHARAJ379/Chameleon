import type { Found } from '@/engine/metadata.ts';
import type { PdfFile } from './use-files.ts';

export function FoundList({ found }: { found: readonly Found[] }) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {found.map(({ group, label, value }, index) => (
        <li key={`${label}-${String(index)}`} className="break-words">
          <b>{label}:</b> {value} <span className="text-muted-foreground">({group})</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The choice on the export screen. Removing is the default, and the list shows exactly what that
 * takes out of this file.
 */
export function MetadataChoice({
  file,
  keep,
  onChange,
}: {
  file: PdfFile;
  keep: boolean;
  onChange: (keep: boolean) => void;
}) {
  const { found } = file;
  return (
    <fieldset className="leaf-sm flex flex-col gap-3 border border-border p-4">
      <legend className="px-1 font-display text-xl font-bold">Hidden details in this PDF</legend>
      <label className="flex gap-3">
        <input
          type="checkbox"
          className="check focus-ring mt-0.5"
          checked={!keep}
          onChange={(event) => {
            onChange(!event.target.checked);
          }}
        />
        <span>
          <b>Remove them from the new PDF.</b> Title, author, subject, keywords, creator, producer,
          dates and XMP data.
        </span>
      </label>
      {found.length === 0 && (
        <p className="text-sm">This PDF carries none, so the new one has none either way.</p>
      )}
      {found.length !== 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">
            {keep
              ? 'These stay in the new PDF, exactly as they are:'
              : 'These will be removed from the new PDF:'}
          </p>
          <FoundList found={found} />
        </div>
      )}
    </fieldset>
  );
}

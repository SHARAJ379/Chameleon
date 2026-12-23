import { Download } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Button } from '@/ui/primitives/button.tsx';

interface SaveLinkProps {
  url: string;
  name: string;
  /** What the button says before the file's name. */
  label: string;
  variant?: ComponentProps<typeof Button>['variant'];
}

/**
 * A button that saves a file, with its name. A name that doesn't fit beside the label goes below it,
 * so that the button is never wider than its place on a phone.
 */
export function SaveLink({ url, name, label, variant }: SaveLinkProps) {
  return (
    <Button
      asChild
      variant={variant}
      className="h-auto min-h-11 max-w-full shrink self-start py-2 text-left leading-snug whitespace-normal"
    >
      <a href={url} download={name}>
        <Download aria-hidden="true" />
        <span className="min-w-0 wrap-anywhere">
          {label} <span className="inline-block">{name}</span>
        </span>
      </a>
    </Button>
  );
}

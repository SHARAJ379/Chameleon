import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/ui/primitives/button.tsx';

export function PagePicker({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Previous page"
        disabled={page === 0}
        onClick={() => {
          onChange(page - 1);
        }}
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <span role="status" className="min-w-28 text-center font-semibold">
        Page {page + 1} of {pages}
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Next page"
        disabled={page >= pages - 1}
        onClick={() => {
          onChange(page + 1);
        }}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
    </div>
  );
}

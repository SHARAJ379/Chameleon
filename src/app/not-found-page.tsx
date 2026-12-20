import { useEffect } from 'react';
import { Link } from 'react-router';
import { Button } from '@/ui/primitives/button.tsx';

export function NotFoundPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = 'Page not found | Chameleon';
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <div className="py-16 sm:py-28">
      <h1 className="max-w-[14ch] text-5xl leading-[0.95] sm:text-7xl">
        There&rsquo;s no page at this address.
      </h1>
      <p className="mt-6 max-w-[44ch] text-lg">
        The link may be mistyped, or the page may have moved.
      </p>
      <Button asChild className="mt-8">
        <Link to="/">Go to the home page</Link>
      </Button>
    </div>
  );
}

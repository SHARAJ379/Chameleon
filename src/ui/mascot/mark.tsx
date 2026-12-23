import { Head } from './pip.tsx';

interface MarkProps {
  className?: string;
}

/** The logo: only Pip's head, which stays clear down to 16px. */
export function Mark({ className }: MarkProps) {
  return (
    <svg
      viewBox="44 -12 292 292"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <Head />
    </svg>
  );
}

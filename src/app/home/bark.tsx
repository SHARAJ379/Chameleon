import './bark.css';

/** A piece of the branch: the wood, and the grain on it. */
export function Bark({ d, className = '' }: { d: string; className?: string }) {
  return (
    <>
      <path d={d} className={`bark ${className}`} />
      <path d={d} className={`grain ${className}`} />
    </>
  );
}

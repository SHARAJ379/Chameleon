/* A photo, for wherever the home page needs one. Drawn for this project. */

const INK = '#10231b';

export interface Palette {
  sky: string;
  sun: string;
  far: string;
  near: string;
  stem: string;
  leaf: string;
  petals: string;
}

const NATURAL: Palette = {
  sky: '#bfe3ee',
  sun: '#ffd66b',
  far: '#7cc58c',
  near: '#3f9a63',
  stem: INK,
  leaf: '#2c6b48',
  petals: '#ee6f8c',
};

/** Fills 120 by 90. */
export function Garden({ colors = NATURAL }: { colors?: Palette }) {
  return (
    <g>
      <rect width="120" height="90" fill={colors.sky} />
      <circle cx="88" cy="24" r="11" fill={colors.sun} />
      <path d="M0 58Q28 34 58 54T120 44V90H0Z" fill={colors.far} />
      <path d="M0 72Q40 54 74 70T120 66V90H0Z" fill={colors.near} />
      <path d="M36 84Q38 64 34 48" stroke={colors.stem} strokeWidth="2.6" fill="none" />
      <path d="M36 72Q48 70 50 60Q38 60 36 72Z" fill={colors.leaf} />
      {[0, 72, 144, 216, 288].map((turn) => (
        <ellipse
          key={turn}
          cx="34"
          cy="37"
          rx="6"
          ry="10"
          fill={colors.petals}
          transform={`rotate(${String(turn)} 34 46)`}
        />
      ))}
      <circle cx="34" cy="46" r="5" fill={colors.sun} />
    </g>
  );
}

/** A printed photo, with a white edge. */
export function PhotoCard({ className }: { className: string }) {
  return (
    <span className={`photo-card ${className}`}>
      <svg viewBox="0 0 120 90" aria-hidden="true">
        <Garden />
      </svg>
    </span>
  );
}

/** What Pip can have on the skin instead of stripes. */
export type Pattern = 'blocks' | 'checks' | 'scales' | 'lines' | 'ripple';

/* JPG saves a picture in square blocks. PNG shows see-through places as checks. */
const BLOCKS = [
  [0, 0, 1],
  [1, 1, 0.55],
  [3, 0, 0.7],
  [2, 2, 1],
  [0, 3, 0.45],
  [3, 3, 0.8],
  [1, 2, 0.3],
  [2, 1, 0.35],
] as const;

export function PatternFill({ id, pattern }: { id: string; pattern: Pattern }) {
  switch (pattern) {
    case 'blocks':
      return (
        <pattern id={id} width="56" height="56" patternUnits="userSpaceOnUse">
          {BLOCKS.map(([x, y, opacity]) => (
            <rect
              key={`${String(x)}-${String(y)}`}
              className="pip-dark"
              x={x * 14}
              y={y * 14}
              width="14"
              height="14"
              opacity={opacity}
            />
          ))}
        </pattern>
      );
    case 'checks':
      return (
        <pattern id={id} width="30" height="30" patternUnits="userSpaceOnUse">
          <path className="pip-dark" d="M0 0H15V15H0ZM15 15H30V30H15Z" />
        </pattern>
      );
    case 'scales':
      return (
        <pattern id={id} width="32" height="28" patternUnits="userSpaceOnUse">
          <path
            className="pip-dark-line"
            strokeWidth="6"
            fill="none"
            d="M0 0A16 14 0 0 0 32 0M-16 14A16 14 0 0 0 16 14A16 14 0 0 0 48 14"
          />
        </pattern>
      );
    case 'lines':
      return (
        <pattern id={id} width="44" height="26" patternUnits="userSpaceOnUse">
          <path
            className="pip-dark-line"
            strokeWidth="6"
            strokeLinecap="round"
            d="M4 6H26M36 6H40M4 19H12M22 19H40"
          />
        </pattern>
      );
    case 'ripple':
      // Rings of the four format colors, from the belly out. The rest is as before.
      return (
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="190" cy="330" r="360">
          {(
            [
              ['webp', 0, 34],
              ['avif', 34, 45],
              ['png', 45, 57],
              [undefined, 57, 100],
            ] as const
          ).flatMap(([skin, from, to]) =>
            [from, to].map((at) => (
              <stop
                key={`${String(skin)}-${String(at)}`}
                data-skin={skin}
                offset={`${String(at)}%`}
                stopColor={skin === undefined ? 'var(--ground)' : 'var(--skin)'}
              />
            )),
          )}
        </radialGradient>
      );
  }
}

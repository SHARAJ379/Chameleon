import { useId } from 'react';
import { useAppearance } from '@/ui/appearance.ts';
import { Button } from './button.tsx';

/** A sun that grows into a moon: a dark disc slides over the core while the rays fold away. */
export function ThemeSwitch() {
  const theme = useAppearance((state) => state.theme);
  const toggleTheme = useAppearance((state) => state.toggleTheme);
  const maskId = useId();
  const dark = theme === 'dark';
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
  return (
    <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={label} title={label}>
      <svg className="theme-icon" viewBox="0 0 24 24" data-dark={dark} aria-hidden="true">
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <circle className="cut" cx="17" cy="7" r="6" fill="black" />
        </mask>
        <circle
          className="core"
          cx="12"
          cy="12"
          r="5"
          fill="currentColor"
          mask={`url(#${maskId})`}
        />
        <g className="rays" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 1.5v2.5M12 20v2.5M1.5 12H4M20 12h2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8" />
        </g>
      </svg>
    </Button>
  );
}

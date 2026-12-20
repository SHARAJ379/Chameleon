import { create } from 'zustand';
import { canSaveWebp } from '@/engine/support.ts';

export type Theme = 'light' | 'dark';

/** Output formats that have their own color. Each id matches a `data-skin` rule in index.css. */
export const SKINS = [
  { id: 'webp', label: 'WebP' },
  { id: 'jpg', label: 'JPG' },
  { id: 'png', label: 'PNG' },
  { id: 'avif', label: 'AVIF' },
] as const;

export type Skin = (typeof SKINS)[number]['id'];

interface Appearance {
  theme: Theme;
  skin: Skin;
  toggleTheme: () => void;
  setSkin: (skin: Skin) => void;
}

const THEME_KEY = 'theme';
const root = document.documentElement;

/** Follows the theme that public/theme-init.js already put on <html> before first paint. */
export const useAppearance = create<Appearance>()((set, get) => ({
  theme: root.dataset['theme'] === 'dark' ? 'dark' : 'light',
  skin: canSaveWebp() ? 'webp' : 'jpg',
  toggleTheme: () => {
    const theme = get().theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage is blocked: the choice still applies until the page closes.
    }
    set({ theme });
  },
  setSkin: (skin) => {
    set({ skin });
  },
}));

useAppearance.subscribe(({ theme, skin }) => {
  root.dataset['theme'] = theme;
  root.dataset['skin'] = skin;
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ({ matches }) => {
  if (hasSavedTheme()) return;
  useAppearance.setState({ theme: matches ? 'dark' : 'light' });
});

function hasSavedTheme(): boolean {
  try {
    return localStorage.getItem(THEME_KEY) !== null;
  } catch {
    return false;
  }
}

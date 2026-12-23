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
/** A color put on for a moment: a file's own, or a pale one with a `data-skin` rule of its own. */
export type Worn = Skin | 'pale';

interface Appearance {
  theme: Theme;
  skin: Skin;
  /** What Pip and the panel wear while a file is being caught. The format stays the same. */
  worn: Worn | null;
  toggleTheme: () => void;
  setSkin: (skin: Skin) => void;
  wear: (worn: Worn | null) => void;
}

const THEME_KEY = 'theme';
const root = document.documentElement;

/** Follows the theme that public/theme-init.js already put on <html> before first paint. */
export const useAppearance = create<Appearance>()((set, get) => ({
  theme: root.dataset['theme'] === 'dark' ? 'dark' : 'light',
  skin: canSaveWebp() ? 'webp' : 'jpg',
  worn: null,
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
    set({ skin, worn: null });
  },
  wear: (worn) => {
    // Called for every movement of a held file, which is only news the first time.
    if (get().worn !== worn) set({ worn });
  },
}));

/** The color of the browser's own bar, where there is one. The same as in public/theme-init.js. */
const BAR = { light: '#f1f6ec', dark: '#0c1914' };

useAppearance.subscribe(({ theme, skin }) => {
  root.dataset['theme'] = theme;
  root.dataset['skin'] = skin;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
});

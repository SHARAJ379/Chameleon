/// <reference types="vite/client" />
import type { Preset } from './types.ts';

/** Every JSON file here is a preset. presets.test.ts checks each one. */
const files = import.meta.glob<Preset>('./*.json', { eager: true, import: 'default' });

export const PRESETS: readonly Preset[] = Object.values(files).sort(
  (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name),
);

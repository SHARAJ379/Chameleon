import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ManifestTransform } from 'workbox-build';

export const integrityOf = (content: Buffer | string) =>
  `sha384-${createHash('sha384').update(content).digest('base64')}`;

/**
 * Lists the exact content of every file in the offline copy. While a new version is being published
 * the host can answer with files from the old one. The browser refuses those, and saves a version
 * whole or not at all; the copy from before stays in use until then.
 */
export function withIntegrity(folder: string): ManifestTransform {
  return (entries) => ({
    manifest: entries.map((entry) => ({
      ...entry,
      integrity: integrityOf(readFileSync(join(folder, entry.url))),
    })),
    warnings: [],
  });
}

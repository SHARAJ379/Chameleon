import type { ErrorCode } from '@/engine/types.ts';

/** What could make a failed file work: another attempt, other settings, or nothing. */
export type Remedy = 'again' | 'settings' | 'none';

const REMEDIES: Readonly<Record<ErrorCode, Remedy>> = {
  // Something in the file itself, which is the same every time.
  unsupported: 'none',
  locked: 'none',
  corrupt: 'none',
  'too-large': 'none',
  'no-text': 'none',
  // The same file and settings end the same way.
  'result-too-large': 'settings',
  'target-unreachable': 'settings',
  // Depends on the moment, such as what else the device is doing.
  'out-of-memory': 'again',
  crashed: 'again',
  'check-failed': 'again',
};

export const remedyFor = (code: ErrorCode): Remedy => REMEDIES[code];

type Tried = { status: string } | { status: 'failed'; remedy: Remedy };

/** Whether converting this file now could give something new. */
export function isWorthTrying(item: Tried): boolean {
  if (item.status === 'done') return false;
  return !('remedy' in item) || item.remedy === 'again';
}

/** Why there is nothing to convert, or null if there is, or if every file is done. */
export function whyStuck(items: readonly Tried[]): string | null {
  if (items.some(isWorthTrying)) return null;
  const failed = items.flatMap((item) => ('remedy' in item ? [item.remedy] : []));
  if (failed.length === 0) return null;
  const one = failed.length === 1;
  if (failed.includes('settings')) {
    return `${one ? 'The file left' : 'The files left'} can’t be converted with these settings. Change them to try again. The reason is on ${one ? 'the file' : 'each file'}.`;
  }
  return `${one ? 'The file left' : 'The files left'} can’t be converted, and trying again won’t help. The reason is on ${one ? 'the file' : 'each file'}.`;
}

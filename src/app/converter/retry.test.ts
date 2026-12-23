import { describe, expect, it } from 'vitest';
import { isWorthTrying, remedyFor, whyStuck, type Remedy } from './retry.ts';

const failed = (remedy: Remedy) => ({ status: 'failed' as const, remedy });
const [done, added] = [{ status: 'done' }, { status: 'added' }];

describe('retrying', () => {
  it('sorts failures by what could help', () => {
    expect(remedyFor('unsupported')).toBe('none');
    expect(remedyFor('corrupt')).toBe('none');
    expect(remedyFor('target-unreachable')).toBe('settings');
    expect(remedyFor('out-of-memory')).toBe('again');
    expect(remedyFor('crashed')).toBe('again');
  });

  it('tries new files, and failed ones only if another attempt could work', () => {
    expect(
      [added, done, failed('again'), failed('settings'), failed('none')].map(isWorthTrying),
    ).toEqual([true, false, true, false, false]);
  });

  it('says why nothing can be converted, only when nothing can', () => {
    expect(whyStuck([done, done])).toBeNull();
    expect(whyStuck([failed('none'), added])).toBeNull();
    expect(whyStuck([failed('none'), failed('again')])).toBeNull();
    expect(whyStuck([done, failed('none')])).toMatch(/^The file left .* won’t help/);
    expect(whyStuck([failed('none'), failed('settings')])).toMatch(
      /^The files left .* Change them/,
    );
  });
});

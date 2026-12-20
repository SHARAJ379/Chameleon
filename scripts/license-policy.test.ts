import { describe, expect, it } from 'vitest';
import { policyProblem } from './license-policy.ts';

const check = (license: string | undefined, name = 'some-package', shipped = true) =>
  policyProblem({ name, license, shipped });

describe('policyProblem', () => {
  it.each(['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC', '(MIT OR GPL-3.0)', 'MIT AND ISC'])(
    'accepts %s',
    (license) => {
      expect(check(license)).toBeNull();
    },
  );

  it.each(['GPL-3.0', 'AGPL-3.0-only', 'LGPL-3.0', 'UNLICENSED', 'MIT AND GPL-2.0'])(
    'rejects %s, even in dev tools',
    (license) => {
      expect(check(license)).toContain(license);
      expect(check(license, 'some-package', false)).toContain(license);
    },
  );

  it('rejects packages that declare no license', () => {
    expect(check(undefined)).toBe('declares no license');
  });

  it('allows the font license for fonts only', () => {
    expect(check('OFL-1.1', '@fontsource-variable/instrument-sans')).toBeNull();
    expect(check('OFL-1.1')).not.toBeNull();
  });

  it('allows MPL tools in development but never in shipped code', () => {
    expect(check('MPL-2.0', 'axe-core', false)).toBeNull();
    expect(check('MPL-2.0', 'axe-core', true)).not.toBeNull();
  });
});

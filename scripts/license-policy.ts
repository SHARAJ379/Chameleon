/** Licenses any dependency may use. LGPL, MPL, OFL and the rest need an entry in EXCEPTIONS. */
const ALLOWED: ReadonlySet<string> = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'ISC',
]);

interface Exception {
  license: string;
  packages: RegExp;
  /** `dev` exceptions fail as soon as the package would ship to users. */
  scope: 'dev' | 'shipped';
  reason: string;
}

/** Each entry is a decision the maintainer made. Ask before adding one. */
const EXCEPTIONS: readonly Exception[] = [
  {
    license: 'OFL-1.1',
    packages: /^@fontsource-variable\//,
    scope: 'shipped',
    reason: 'The standard license for open fonts. Fonts only.',
  },
  {
    license: 'LGPL-3.0',
    packages: /^libheif-js$/,
    scope: 'shipped',
    reason:
      'Opens HEIC photos. Not modified. Its WebAssembly is a separate file, loaded only for HEIC; ' +
      'its JavaScript half is bundled into the worker, and can be swapped by rebuilding from source.',
  },
  {
    license: 'MPL-2.0',
    packages: /^(@axe-core\/playwright|axe-core|lightningcss(-.+)?)$/,
    scope: 'dev',
    reason: 'Accessibility tests and the CSS compiler inside Tailwind and Vite.',
  },
  {
    license: 'BlueOak-1.0.0',
    packages: /.*/,
    scope: 'dev',
    reason: 'Permissive, similar to MIT. Used by file-matching helpers in the build tools.',
  },
  {
    license: 'CC-BY-4.0',
    packages: /^caniuse-lite$/,
    scope: 'dev',
    reason: 'Browser support data read by the build tools.',
  },
];

export interface Dependency {
  name: string;
  license: string | undefined;
  shipped: boolean;
}

/** Returns why a dependency breaks the policy, or null when it is fine. */
export function policyProblem({ name, license, shipped }: Dependency): string | null {
  if (license === undefined || license === '') return 'declares no license';

  const options = license.replace(/^\(|\)$/g, '').split(' OR ');
  const accepted = options.some((option) =>
    // "A AND B" means both apply, so both have to pass.
    option.split(' AND ').every((id) => isAccepted(id.trim(), name, shipped)),
  );
  if (accepted) return null;
  return `uses ${license}, which the policy does not allow ${shipped ? 'in shipped code' : 'even in dev tools'}`;
}

function isAccepted(license: string, name: string, shipped: boolean): boolean {
  if (ALLOWED.has(license)) return true;
  return EXCEPTIONS.some(
    (exception) =>
      exception.license === license &&
      exception.packages.test(name) &&
      (exception.scope === 'shipped' || !shipped),
  );
}

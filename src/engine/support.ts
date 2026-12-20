/** A tiny module that only compiles where WebAssembly SIMD exists. */
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11,
]);

/** The WebP encoder needs SIMD, which Safari has from 16.4. */
export function canSaveWebp(): boolean {
  return WebAssembly.validate(SIMD_PROBE);
}

export const NO_WEBP = 'This browser is too old to save WebP. Choose JPG or PNG, or update Safari.';

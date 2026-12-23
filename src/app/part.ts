/**
 * For the parts of the app that are fetched when needed. If one can't be, public/recover.js reloads
 * the page or asks to. Until then this never settles, so the page that is open stays as it is, with
 * its files, instead of being replaced by an error page.
 */
export function part<T>(loading: Promise<T>): Promise<T> {
  // Vite only reports failed parts in a build, so in development the error is shown as usual.
  if (!import.meta.env.PROD) return loading;
  return loading.catch(() => new Promise<never>(() => undefined));
}

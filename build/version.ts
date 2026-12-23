import { execFileSync } from 'node:child_process';
import type { Plugin } from 'vite';

export const currentCommit = () =>
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

/** Says which commit a deployed copy was built from, so that the live tests can wait for it. */
export function version(): Plugin {
  return {
    name: 'chameleon:version',
    apply: 'build',
    generateBundle() {
      // Cloudflare's name for it. Its builds may not have the git history.
      const commit = process.env['WORKERS_CI_COMMIT_SHA'] ?? currentCommit();
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify({ commit })}\n`,
      });
    },
  };
}

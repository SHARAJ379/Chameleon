import { TOOLS } from './tools.ts';

/** The public address, for the tags search engines and link previews read. No trailing slash. */
export const SITE_URL = 'https://chameleon.sharajrsudp.workers.dev';

export const HOME_TITLE = 'Chameleon: the private file converter';
export const HOME_DESCRIPTION =
  'Convert images and PDFs in your browser without uploading them. Free and open source, with no signup, and photo and signature presets for Indian exam forms.';

export const PRIVACY_TITLE = 'Privacy';
export const PRIVACY_DESCRIPTION =
  'What Chameleon does and doesn’t do with your files, what it saves on your device, and what its host can see.';

/** The title for an address. Pages with a more exact one set it themselves. */
export function titleFor(pathname: string): string {
  const path = pathname.replace(/^\/|\/$/g, '');
  if (path === 'privacy') return `${PRIVACY_TITLE} | Chameleon`;
  const tool = TOOLS.find((one) => one.path !== '' && one.path === path.split('/')[0]);
  return tool === undefined ? HOME_TITLE : `${tool.name} | Chameleon`;
}

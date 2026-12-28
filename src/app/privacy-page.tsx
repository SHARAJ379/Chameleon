import type { ReactNode } from 'react';
import { REPO_URL } from './links.ts';

/** Keep this true: it describes storage, requests and hosting as they are. Change the date too. */
export function PrivacyPage() {
  return (
    <div className="max-w-[70ch] pt-6">
      <h1 className="text-4xl leading-none sm:text-6xl">Privacy</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Last updated: <time dateTime="2026-12-28">28 December 2026</time>
      </p>
      <p className="mt-4 text-lg">
        Your files are opened, changed and saved on your own device. They aren’t sent to us or to
        anyone else. Chameleon is an open-source project by Sharaj R Shetty.
      </p>

      <Part title="What this site doesn’t do">
        <ul className="list-disc space-y-2 pl-5">
          <li>It doesn’t upload your files, their names or what’s in them.</li>
          <li>It has no accounts, ads, analytics or trackers, and it sets no cookies.</li>
          <li>
            It loads no scripts, fonts or images from other sites. A security policy tells your
            browser to block the app from connecting to any other server.
          </li>
          <li>
            Inside another app, such as LinkedIn, Instagram or WhatsApp, it shows a message about
            downloads and can offer a Share button. It recognizes these on your device, from what
            the browser says about itself. A file only goes to another app if you press Share and
            choose one.
          </li>
        </ul>
      </Part>

      <Part title="What’s saved on your device">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <b>A copy of the app</b>, so it works offline. It holds the app’s own files, never
            yours.
          </li>
          <li>
            <b>Your light or dark choice</b>, once you use the theme switch.
          </li>
        </ul>
        <p>
          Nothing else is saved. Conversion settings, passwords, signatures and the files you open
          stay in memory, and are gone when you close or reload the page. Files you download are
          saved wherever your browser puts downloads.
        </p>
        <p>
          To remove the app copy and your theme choice, clear this site’s data in your browser’s
          settings.
        </p>
      </Part>

      <Part title="What the host can see">
        <p>
          The site is hosted by Cloudflare. Like any web host, it receives the usual details when
          your browser downloads the app: your IP address, your browser type, the address of the
          page and the time. It may keep them in its own logs.
        </p>
        <p>
          Cloudflare also asks browsers to report failed connections to this site. If a page can’t
          load, some browsers send Cloudflare a short report with the address and the error. It
          never includes your files.
        </p>
        <p>
          <a className="footer-link focus-ring" href="https://www.cloudflare.com/privacypolicy/">
            Cloudflare’s privacy policy
          </a>{' '}
          covers what it does with these.
        </p>
      </Part>

      <Part title="Links to other sites">
        <p>
          Some links go to GitHub, or to the official source of an exam preset. Those sites have
          their own privacy rules. Nothing is requested from them until you follow a link.
        </p>
      </Part>

      <Part title="Check it yourself">
        <p>
          Open your browser’s developer tools and watch the Network tab while you convert a file, or{' '}
          <a className="footer-link focus-ring" href={REPO_URL}>
            read the source code
          </a>
          . Found something that doesn’t match this page?{' '}
          <a className="footer-link focus-ring" href={`${REPO_URL}/security/advisories/new`}>
            Report it privately
          </a>
          .
        </p>
      </Part>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 flex flex-col gap-3">
      <h2 className="text-2xl sm:text-3xl">{title}</h2>
      {children}
    </section>
  );
}

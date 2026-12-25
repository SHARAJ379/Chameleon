import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, NavigationType, Outlet, useLocation, useNavigationType } from 'react-router';
import { Announcer } from '@/ui/announce.tsx';
import { Mark } from '@/ui/mascot/mark.tsx';
import { Button } from '@/ui/primitives/button.tsx';
import { ThemeSwitch } from '@/ui/primitives/theme-switch.tsx';
import { useConverter } from './converter/store.ts';
import { REPO_URL } from './links.ts';
import { titleFor } from './site.ts';
import { ToolMenu } from './tool-menu.tsx';
import { UpdateMessage } from './update-message.tsx';
import { Wipe } from './wipe.tsx';

export function Layout() {
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const lastPath = useRef(pathname);
  const navigation = useNavigationType();

  // Before the page's own effects, so that a page with a more exact title has the last word.
  useLayoutEffect(() => {
    document.title = titleFor(pathname);
  }, [pathname]);

  // Client-side navigation doesn't move focus by itself, so screen readers would miss the new page.
  useEffect(() => {
    if (lastPath.current !== pathname) {
      main.current?.focus({ preventScroll: true });
      // A new page starts at its top. Going back returns to where you were.
      if (navigation !== NavigationType.Pop) window.scrollTo(0, 0);
    }
    lastPath.current = pathname;
  }, [pathname, navigation]);

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-w-360 flex-col px-4 sm:px-8 lg:px-12">
      <a
        href="#main"
        className="leaf-sm focus-ring sr-only bg-foreground px-5 py-3 font-semibold text-background focus:not-sr-only focus:absolute focus:top-3 focus:left-[max(0.75rem,env(safe-area-inset-left))] focus:z-10"
      >
        Skip to content
      </a>
      <Header />
      <ToolMenu />
      <main id="main" ref={main} tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <Footer atHome={pathname === '/'} />
      <UpdatePrompt />
      <Wipe />
      <Announcer />
    </div>
  );
}

function Header() {
  return (
    <header className="flex items-center justify-between py-4 sm:py-6">
      <Link to="/" className="leaf-sm focus-ring flex items-center gap-2.5 pr-2">
        <Mark className="size-10" />
        <span className="font-display text-2xl font-extrabold tracking-tight">Chameleon</span>
      </Link>
      <div className="flex items-center gap-1">
        <Button asChild variant="ghost" className="px-3 max-[22rem]:px-2 sm:px-5">
          <a href={REPO_URL}>
            <span>
              Source<span className="max-sm:sr-only"> code</span>
            </span>
          </a>
        </Button>
        <ThemeSwitch />
      </div>
    </header>
  );
}

/** On the home page, it is the end of the last section, and in its color. */
function Footer({ atHome }: { atHome: boolean }) {
  return (
    <footer
      data-ground={atHome ? 'night' : undefined}
      className="mt-12 flex flex-col gap-x-10 gap-y-4 border-t border-border py-8 text-sm text-muted-foreground md:flex-row md:items-baseline md:justify-between"
    >
      <p className="max-w-[62ch]">
        This site saves two things in your browser: your light or dark choice, and a copy of the app
        so it works offline.
      </p>
      <p className="flex shrink-0 flex-wrap gap-x-6 gap-y-2">
        <Link className="footer-link focus-ring" to="/privacy">
          Privacy
        </Link>
        <a className="footer-link focus-ring" href={`${REPO_URL}/blob/main/LICENSE`}>
          MIT license
        </a>
        <a className="footer-link focus-ring" href="/THIRD_PARTY_LICENSES.txt">
          Third-party licenses
        </a>
      </p>
    </footer>
  );
}

/** At the bottom edge, except where Convert is. There, the message is in the page, below the files. */
function UpdatePrompt() {
  const { pathname } = useLocation();
  const converting = useConverter((state) => state.items.length > 0) && pathname === '/';
  return (
    <div role="status" className="update-toast">
      {!converting && <UpdateMessage className="shadow-lg" />}
    </div>
  );
}

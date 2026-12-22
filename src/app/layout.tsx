import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, NavigationType, Outlet, useLocation, useNavigationType } from 'react-router';
import { Announcer } from '@/ui/announce.tsx';
import { Mark } from '@/ui/mascot/mark.tsx';
import { Button } from '@/ui/primitives/button.tsx';
import { ThemeSwitch } from '@/ui/primitives/theme-switch.tsx';
import { REPO_URL } from './links.ts';
import { useOffline } from './offline.ts';
import { titleFor } from './site.ts';
import { ToolMenu } from './tool-menu.tsx';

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
    <div className="mx-auto flex min-h-dvh max-w-360 flex-col px-4 sm:px-8 lg:px-12">
      <a
        href="#main"
        className="leaf-sm focus-ring sr-only bg-foreground px-5 py-3 font-semibold text-background focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10"
      >
        Skip to content
      </a>
      <Header />
      <ToolMenu />
      <main id="main" ref={main} tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <Footer />
      <UpdatePrompt />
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
        <Button asChild variant="ghost" className="px-3 sm:px-5">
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

function Footer() {
  return (
    <footer className="mt-12 flex flex-col gap-x-10 gap-y-4 border-t border-border py-8 text-sm text-muted-foreground md:flex-row md:items-baseline md:justify-between">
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

function UpdatePrompt() {
  const updateWaiting = useOffline((state) => state.updateWaiting);
  const update = useOffline((state) => state.update);
  return (
    <div role="status" className="fixed inset-x-4 bottom-4 z-10 flex justify-center">
      {updateWaiting && (
        <p className="leaf-sm flex items-center gap-4 border border-border bg-background py-2 pr-2 pl-5 shadow-lg">
          A new version is ready.
          <Button onClick={update}>Reload</Button>
        </p>
      )}
    </div>
  );
}

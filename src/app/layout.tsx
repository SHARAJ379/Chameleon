import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
  Link,
  NavLink,
  NavigationType,
  Outlet,
  useLocation,
  useNavigationType,
} from 'react-router';
import { Announcer } from '@/ui/announce.tsx';
import { Mark } from '@/ui/mascot/mark.tsx';
import { Button } from '@/ui/primitives/button.tsx';
import { ThemeSwitch } from '@/ui/primitives/theme-switch.tsx';
import { useConverter } from './converter/store.ts';
import { REPO_URL } from './links.ts';
import { titleFor } from './site.ts';
import './header.css';
import { toolAt, TOOLS } from './tools.ts';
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
        className="leaf-sm focus-ring sr-only bg-foreground px-5 py-3 font-semibold text-background focus:not-sr-only focus:absolute focus:top-3 focus:left-[max(0.75rem,env(safe-area-inset-left))] focus:z-20"
      >
        Skip to content
      </a>
      <Header />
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

/** The tools the header links to, in this order. */
const LINKS = ['compress', 'merge', 'sign', 'split', 'presets'].flatMap(
  (path) => TOOLS.find((tool) => tool.path === path) ?? [],
);

/** Whether the page has been scrolled, and the colors of the section that is under the header. */
function useScrolled(header: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const look = () => {
      const bar = header.current;
      if (bar === null) return;
      bar.toggleAttribute('data-scrolled', window.scrollY > 8);
      const middle = bar.offsetHeight / 2;
      const under = [...document.querySelectorAll('[data-ground]')].find((section) => {
        const { top, bottom } = section.getBoundingClientRect();
        return top <= middle && bottom > middle;
      });
      // What the section is painted with fades to a new theme. These are the new colors at once.
      const colors = under && getComputedStyle(under);
      bar.style.setProperty('--under', colors?.getPropertyValue('--ground') ?? '');
      bar.style.setProperty('--on-under', colors?.getPropertyValue('--on-ground') ?? '');
    };
    look();
    const theme = new MutationObserver(look);
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    addEventListener('scroll', look, { passive: true });
    addEventListener('resize', look);
    return () => {
      theme.disconnect();
      removeEventListener('scroll', look);
      removeEventListener('resize', look);
    };
  }, [header]);
}

/** The one leaf under the open tool. It slides there from the last one. */
function useMarker(list: RefObject<HTMLUListElement | null>, path: string | undefined) {
  const [at, setAt] = useState<{ left: number; category: string }>();
  useLayoutEffect(() => {
    const place = () => {
      const item = list.current?.querySelector<HTMLElement>(`[data-path="${path ?? ''}"]`);
      setAt(
        item?.offsetWidth
          ? {
              left: item.offsetLeft + item.offsetWidth / 2,
              category: item.dataset['category'] ?? '',
            }
          : undefined,
      );
    };
    place();
    const resized = new ResizeObserver(place);
    if (list.current) resized.observe(list.current);
    return () => {
      resized.disconnect();
    };
  }, [list, path]);
  return at;
}

/** Pip in the logo blinks, and looks toward a mouse. In between there is nothing to draw. */
function useLivelyLogo(logo: RefObject<HTMLAnchorElement | null>) {
  useEffect(() => {
    const head = logo.current?.querySelector('svg');
    if (head == null) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const eyes = head.querySelectorAll("[data-part$='Eye']");
    const blinks = setInterval(() => {
      if (calm.matches) return;
      for (const eye of eyes) eye.animate({ scale: ['1 1', '1 0.08', '1 1'] }, 200);
    }, 5000);

    const pupils = head.querySelectorAll<SVGElement>("[data-part$='Pupil']");
    let box = new DOMRect();
    let [mouseX, mouseY, frame] = [0, 0, 0];
    const turn = () => {
      frame = 0;
      const [x, y] = [mouseX - box.x - box.width / 2, mouseY - box.y - box.height / 2];
      const reach = 11 / Math.max(Math.hypot(x, y), 60);
      const translate = `${(x * reach).toFixed(1)}px ${(y * reach).toFixed(1)}px`;
      for (const pupil of pupils) pupil.style.translate = translate;
    };
    // A mouse moves many times in a frame, so this only takes note. The next frame does the rest. The
    // logo is measured here, because by then the large Pip has moved, and all of it would be laid out
    // once more just for that.
    const note = ({ pointerType, clientX, clientY }: PointerEvent) => {
      if (pointerType !== 'mouse' || calm.matches) return;
      [mouseX, mouseY] = [clientX, clientY];
      if (frame !== 0) return;
      box = head.getBoundingClientRect();
      frame = requestAnimationFrame(turn);
    };
    addEventListener('pointermove', note, { passive: true });
    return () => {
      clearInterval(blinks);
      cancelAnimationFrame(frame);
      removeEventListener('pointermove', note);
    };
  }, [logo]);
}

function Header() {
  const bar = useRef<HTMLElement>(null);
  useScrolled(bar);
  const current = toolAt(useLocation().pathname);
  const logo = useRef<HTMLAnchorElement>(null);
  useLivelyLogo(logo);
  const list = useRef<HTMLUListElement>(null);
  const marker = useMarker(list, current?.path);
  return (
    <header ref={bar} className="site-header" data-home={current?.path === '' || undefined}>
      <Link ref={logo} to="/" className="leaf-sm focus-ring header-logo">
        <Mark className="size-10" />
        <span className="header-name font-display text-2xl font-extrabold tracking-tight">
          Chameleon
        </span>
      </Link>
      <ToolMenu />
      <nav aria-label="Popular tools" className="header-links">
        <ul ref={list}>
          {LINKS.map((tool) => (
            <li key={tool.path} data-path={tool.path} data-category={tool.category}>
              <NavLink to={`/${tool.path}`} className="focus-ring">
                {tool.header}
                <i aria-hidden="true" />
              </NavLink>
            </li>
          ))}
          {marker && (
            <li
              aria-hidden="true"
              className="header-marker"
              data-category={marker.category}
              style={{ translate: `${String(marker.left)}px` }}
            >
              <i />
            </li>
          )}
        </ul>
      </nav>
      <div className="header-end">
        <Button asChild variant="ghost" className="header-star">
          <a href={REPO_URL}>
            <svg viewBox="0 0 16 16" className="size-5" fill="currentColor" aria-hidden="true">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
            </svg>
            <span className="header-star-text">Star on GitHub</span>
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
        <a className="footer-link focus-ring md:hidden" href={REPO_URL}>
          Star on GitHub
        </a>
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

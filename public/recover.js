// Recovers when part of the app can't be fetched, which can happen for a moment while a new version
// is being published. It is loaded first and depends on nothing, so it works if the app never starts.
//
// It reloads at most once, and stores nothing to know that: the browser itself says whether this
// page load was already a reload. After that, or if a reload could lose something, it only asks.
(() => {
  const root = document.documentElement;

  // Everything a reload could lose begins with one of these: opening files, changing a setting,
  // typing, or drawing a signature. A tool that takes input in another way (a camera, say) must set
  // data-in-use itself. It is never unset, because work can outlive the control that started it.
  const inUse = () => root.dataset.inUse !== undefined;
  const use = () => {
    root.dataset.inUse = '';
    removeEventListener('beforeunload', leave);
  };

  // Going to another page cancels downloads, which looks like files failing. Only listened to until
  // the page is in use, because some browsers then stop keeping it, and its files, for the Back button.
  let left = 0;
  const leave = () => {
    left = Date.now();
  };
  addEventListener('beforeunload', leave);

  for (const type of ['input', 'change', 'drop', 'paste']) addEventListener(type, use, true);
  addEventListener(
    'pointerdown',
    ({ target }) => {
      if (target instanceof Element && target.closest('canvas') !== null) use();
    },
    true,
  );

  // The app only changes the address once the next page has loaded. If that page is what's missing,
  // reloading should lead to it, not back to the page the link was on.
  let clicked = null;
  addEventListener(
    'click',
    ({ target }) => {
      const link = target instanceof Element ? target.closest('a[href]') : null;
      if (link === null) return;
      const inside = link.origin === location.origin && link.target === '';
      clicked = inside ? { from: location.href, to: link.href } : null;
    },
    true,
  );

  const reload = () => {
    if (clicked !== null && clicked.from === location.href && clicked.to !== clicked.from) {
      history.pushState(null, '', clicked.to);
    }
    location.reload();
  };

  const alreadyReloaded = () => {
    const [entry] = performance.getEntriesByType('navigation');
    return entry === undefined || entry.type === 'reload';
  };
  const mayReload = () => !inUse() && !alreadyReloaded();

  /** Whether the app got as far as showing a page. */
  const started = () => document.querySelector('#root h1') !== null;

  /** Asks the server itself. The offline copy only answers for addresses it knows exactly. */
  const ask = (url) => {
    const fresh = new URL(url, location.href);
    if (navigator.serviceWorker?.controller) fresh.searchParams.set('check', '');
    // This also replaces a wrong answer that the browser may have kept.
    return fetch(fresh, { cache: 'reload' });
  };

  /** Whether the server now has a page and every file that page starts with. */
  const isWhole = async (failedUrl) => {
    try {
      if (failedUrl) await ask(failedUrl);
      const html = await (await ask(location.href)).text();
      const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)];
      const answers = await Promise.all(files.map(([, url]) => ask(url)));
      return (
        answers.length > 0 &&
        answers.every(
          ({ ok, headers }) => ok && !(headers.get('content-type') ?? '').includes('text/html'),
        )
      );
    } catch {
      return false; // Offline, or the server can't be reached.
    }
  };

  /** If even the start of the app is broken, the offline copy may be why. It holds no user data. */
  const dropBrokenCopy = async () => {
    if (started() || !navigator.serviceWorker?.controller) return;
    try {
      const all = await navigator.serviceWorker.getRegistrations();
      await Promise.all(all.map((registration) => registration.unregister()));
      await Promise.all((await caches.keys()).map((name) => caches.delete(name)));
    } catch {
      // Storage is blocked, so there is no copy either.
    }
  };

  let failed = false;
  const recover = async (failedUrl) => {
    if (failed) return;
    failed = true;
    if (Date.now() - left < 5000) await new Promise((resolve) => setTimeout(resolve, 5000));
    // A new version takes a few seconds to reach everywhere, and there is only one reload to use.
    for (const wait of [0, 1000, 2000]) {
      if (!mayReload() || navigator.onLine === false) break;
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      if (!(await isWhole(failedUrl))) continue;
      await dropBrokenCopy();
      if (!mayReload()) break;
      reload();
      return;
    }
    if (document.readyState === 'loading') {
      addEventListener('DOMContentLoaded', () => showMessage(failedUrl), { once: true });
    } else {
      showMessage(failedUrl);
    }
  };

  /** Styled from here, because the stylesheet may be what's missing. */
  const showMessage = (failedUrl) => {
    const dark = root.dataset.theme === 'dark';
    const [ink, paper] = dark ? ['#eef3e8', '#0c1914'] : ['#10231b', '#f1f6ec'];
    const running = started();

    const box = document.createElement('div');
    box.setAttribute('role', 'alert');
    box.dataset.testid = 'recover';
    Object.assign(box.style, {
      boxSizing: 'border-box',
      padding: '1.25rem',
      color: ink,
      background: paper,
      font: '1.0625rem/1.5 system-ui, sans-serif',
    });
    Object.assign(
      box.style,
      running
        ? {
            position: 'fixed',
            inset: 'auto 0 0',
            zIndex: '20',
            borderTop: `3px solid ${ink}`,
            // Clear of a phone's notch and home indicator.
            paddingRight: 'max(1.25rem, env(safe-area-inset-right))',
            paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
            paddingLeft: 'max(1.25rem, env(safe-area-inset-left))',
          }
        : { maxWidth: '34rem', margin: '15vh auto 0' },
    );

    const title = document.createElement(running ? 'p' : 'h1');
    title.textContent = running
      ? 'Part of the app couldn’t load.'
      : 'Chameleon couldn’t load completely.';
    Object.assign(title.style, { margin: '0', fontWeight: '700' });
    if (!running) title.style.fontSize = '1.75rem';

    const text = document.createElement('p');
    text.textContent = inUse()
      ? 'What you have open is still here. A reload clears it, so save anything you need first.'
      : 'A new version may be on its way, or the connection dropped. Reload to try again.';
    text.style.margin = '0.25rem 0 0.875rem';

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Reload';
    Object.assign(button.style, {
      minHeight: '2.75rem',
      padding: '0 1.5rem',
      border: '0',
      borderRadius: '1.1rem 0.3rem',
      color: paper,
      background: ink,
      font: 'inherit',
      fontWeight: '600',
      cursor: 'pointer',
    });
    button.addEventListener('click', async () => {
      button.disabled = true;
      if (await isWhole(failedUrl)) await dropBrokenCopy();
      reload();
    });

    box.append(title, text, button);
    if (!running) document.getElementById('root')?.setAttribute('hidden', '');
    document.body.append(box);
    if (!running) return;
    // Room to scroll the end of the page out from under the message, and to keep Convert above it.
    document.body.style.paddingBottom = `${box.offsetHeight}px`;
    root.style.setProperty('--message-height', `${box.offsetHeight}px`);
  };

  // The scripts and styles in the page itself. These events don't bubble, but they can be captured.
  addEventListener(
    'error',
    ({ target }) => {
      const isScript = target instanceof HTMLScriptElement;
      const isStyle = target instanceof HTMLLinkElement && target.rel === 'stylesheet';
      const url = isScript ? target.src : isStyle ? target.href : '';
      if (url.startsWith(`${location.origin}/assets/`)) void recover(url);
    },
    true,
  );
  // Parts loaded later. Vite sends this event. Some browsers name the file in the message.
  addEventListener('vite:preloadError', ({ payload }) => {
    const [url] = /https?:\/\/\S+\.(?:js|css)/.exec(String(payload?.message)) ?? [];
    void recover(url?.startsWith(`${location.origin}/`) ? url : undefined);
  });
})();

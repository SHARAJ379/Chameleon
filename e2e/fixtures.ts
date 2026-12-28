import { test as base, expect, type Locator, type Page } from '@playwright/test';

interface Fixtures {
  /** Console warnings and errors so far. Any left at the end fail the test. */
  consoleProblems: string[];
}

export const test = base.extend<Fixtures>({
  consoleProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (!['error', 'warning'].includes(message.type())) return;
        // WebKit's own note about a chunk fetched ahead of a page that is then opened a moment later.
        if (message.text().includes('was preloaded using link preload but not used')) return;
        // Said on every page by tests that ask to go without the offline copy.
        if (message.text() === 'Service Worker registration blocked by Playwright') return;
        problems.push(message.text());
      });
      page.on('pageerror', (error) => problems.push(error.message));
      await use(problems);
      expect(problems, 'console warnings and errors').toEqual([]);
    },
    { auto: true },
  ],
});

/** Opens pages from now on as if this theme had been chosen with the switch. */
export async function chooseTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((chosen) => {
    localStorage.setItem('theme', chosen);
  }, theme);
}

/** The button for an output format. The tiles further down name the formats too. */
export const formatButton = (page: Page, name: string): Locator =>
  page.getByRole('group', { name: 'Convert to' }).getByText(name, { exact: true });

/** For tests that open an address that doesn't exist, which browsers report in the console. */
export function forget404(consoleProblems: string[]): void {
  expect(consoleProblems.filter((text) => !text.includes('404'))).toEqual([]);
  consoleProblems.length = 0;
}

/** Buttons on the page whose icon is less than 6px from their label. */
export function tightIcons(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.btn')].flatMap((button) => {
      const icon = button.querySelector('svg.lucide')?.getBoundingClientRect();
      const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      let text = texts.nextNode();
      while (text?.textContent?.trim() === '') text = texts.nextNode();
      if (icon === undefined || icon.width === 0 || text === null) return [];
      const range = document.createRange();
      range.selectNodeContents(text);
      const label = range.getBoundingClientRect();
      const gap = Math.max(label.left - icon.right, icon.left - label.right);
      return gap < 6 ? [`${text.textContent?.trim() ?? ''}: ${gap.toFixed(1)}px`] : [];
    }),
  );
}

/**
 * Scroll positions at which something is on top of this button, on its way through the screen. Where
 * the header stays at the top, the screen begins below it.
 */
export function coveredAt(button: Locator): Promise<number[]> {
  return button.evaluate((element) => {
    const covered: number[] = [];
    for (let y = 0; y <= document.documentElement.scrollHeight - innerHeight; y += 8) {
      window.scrollTo({ top: y, behavior: 'instant' });
      const { left, right, top, bottom } = element.getBoundingClientRect();
      const start = Math.max(
        0,
        document.querySelector('header')?.getBoundingClientRect().bottom ?? 0,
      );
      const points = [left + 12, (left + right) / 2, right - 12].flatMap((x) => [
        [x, top + 6] as const,
        [x, bottom - 6] as const,
      ]);
      const onScreen = points.filter(([, at]) => at >= start && at < innerHeight);
      const free = onScreen.every(([x, at]) => element.contains(document.elementFromPoint(x, at)));
      if (!free) covered.push(y);
    }
    return covered;
  });
}

/**
 * Numbers with their unit, dimensions and ranges that a line could break in, whatever the width. Each
 * is laid out once more in no width at all, where a browser takes every break that it may.
 */
export function splitUnits(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const number = String.raw`\d[\d.,]*`;
    const joined = String.raw`[\s\u2060]*[×–-][\s\u2060]*${number}`;
    const unit = String.raw`\s?(?:%|(?:[KMG]?B|bytes?|million|pixels?|px|mm|cm|inch(?:es)?|dpi|pages?)\b)`;
    const measure = new RegExp(`${number}(?:(?:${joined})+(?:${unit})*|(?:${unit})+)`, 'g');

    // Each block with its whole text, which can come in many pieces, and whether each letter wraps.
    const blocks = new Map<Element, { text: string; wraps: boolean[] }>();
    const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = nodes.nextNode(); node !== null; node = nodes.nextNode()) {
      const parent = node.parentElement;
      if (parent === null || parent.getClientRects().length === 0) continue;
      let element: Element = parent;
      while (getComputedStyle(element).display === 'inline' && element.parentElement !== null) {
        element = element.parentElement;
      }
      const block = blocks.get(element) ?? { text: '', wraps: [] };
      blocks.set(element, block);
      const wraps = !['nowrap', 'pre'].includes(getComputedStyle(parent).whiteSpace);
      const text = node.textContent ?? '';
      block.text += text;
      block.wraps.push(...Array<boolean>(text.length).fill(wraps));
    }

    const probe = document.createElement('div');
    Object.assign(probe.style, { position: 'absolute', width: '0', visibility: 'hidden' });
    document.body.append(probe);
    const range = document.createRange();
    const split: string[] = [];
    for (const { text, wraps } of blocks.values()) {
      for (const { 0: found, index } of text.matchAll(measure)) {
        if (!wraps.slice(index, index + found.length).includes(true)) continue;
        probe.textContent = found;
        range.selectNodeContents(probe);
        const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top)));
        if (lines.size > 1) split.push(found);
      }
    }
    probe.remove();
    return split;
  });
}

/** Waits for the badge that says the app is saved. The footer mentions working offline too. */
export async function waitUntilSavedOffline(page: Page): Promise<void> {
  // Every codec is saved too, several megabytes in all, which takes a while on a busy machine.
  await expect(page.getByText('Works offline', { exact: true })).toBeVisible({ timeout: 20_000 });
}

export { expect };

/** Playwright's WebKit for Windows can't draw off screen, unlike Safari. */
export const canDraw = (page: Page) => page.evaluate(() => typeof OffscreenCanvas !== 'undefined');

import type { Locator, Page } from '@playwright/test';

/*
 * Checks of what is on the screen, from its pixels. The home page paints its colors on elements that
 * are not the text's parents, so nothing in the page's own data says what is behind a word.
 */

/** Text whose contrast with what is painted behind it is under WCAG AA, with the ratio. */
export async function faintText(page: Page): Promise<string[]> {
  const texts = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const read = (color: string) => {
      if (context === null) throw new Error('no canvas');
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    const found = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
      const element = node.parentElement;
      const text = node.textContent?.trim() ?? '';
      if (element === null || text === '' || !element.checkVisibility()) continue;
      // Only for screen readers.
      if (element.closest('.sr-only') !== null) continue;
      if (element.getBoundingClientRect().width <= 1) continue;
      const style = getComputedStyle(element);
      let opacity = 1;
      for (let one: Element | null = element; one !== null; one = one.parentElement) {
        opacity *= Number(getComputedStyle(one).opacity);
      }
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const { x, y, width, height } of range.getClientRects()) {
        if (width < 2 || height < 2) continue;
        const color = read(element instanceof SVGElement ? style.fill : style.color);
        const at = [x + scrollX, y + scrollY, width, height] as const;
        found.push({ text, at, color, opacity, need: large ? 3 : 4.5 });
      }
    }
    // Gone from the picture, but not from the page.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { color: transparent !important; -webkit-text-fill-color: transparent !important }' +
        'svg text { fill: transparent !important }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return found;
  });
  const picture = (await page.screenshot({ fullPage: true })).toString('base64');
  return page.evaluate(
    async ({ picture, texts }) => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.slice(0, -1);
      const bytes = Uint8Array.from(atob(picture), (one) => one.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context === null) throw new Error('no canvas');
      context.drawImage(image, 0, 0);
      const luminance = (color: readonly number[]) => {
        const [r = 0, g = 0, b = 0] = color.map((value) => {
          const share = value / 255;
          return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return texts.flatMap(({ text, at, color, opacity, need }) => {
        const [x, y, width, height] = at.map(Math.round) as [number, number, number, number];
        const { data } = context.getImageData(x, y, width, height);
        const ratios: number[] = [];
        for (let i = 0; i < data.length; i += 4 * 7) {
          const behind = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
          const alpha = ((color[3] ?? 255) / 255) * opacity;
          const shown = behind.map(
            (value, part) => (color[part] ?? 0) * alpha + value * (1 - alpha),
          );
          const [one, other] = [luminance(shown), luminance(behind)];
          ratios.push((Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05));
        }
        // The usual one, so that a line through a word doesn't count.
        const usual = ratios.sort((a, b) => a - b)[ratios.length >> 1] ?? 0;
        return usual < need ? [`${text.slice(0, 40)}: ${usual.toFixed(2)}`] : [];
      });
    },
    { picture, texts },
  );
}

/** Words below the converter that share a place with a drawing. The window must hold the whole page. */
export function wordsOnDrawings(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // Most drawings can't be clicked, and then the browser wouldn't say where they are.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('* { pointer-events: auto !important }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    const found = new Set<string>();
    const grounds = document.querySelector('.grounds');
    if (grounds === null) throw new Error('nothing below the converter');
    const DRAWN = 'svg *, .leaf, .photo-card';
    const boxes = [...grounds.querySelectorAll(DRAWN)].map((one) => one.getBoundingClientRect());
    const walk = document.createTreeWalker(grounds, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
      const element = node.parentElement;
      const text = node.textContent?.trim() ?? '';
      if (element === null || text === '' || !element.checkVisibility()) continue;
      if (element.closest('[aria-hidden]') !== null) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const { left, right, top, height } of range.getClientRects()) {
        for (let x = left; x <= right; x += 4) {
          for (const part of [0.25, 0.5, 0.75]) {
            const y = top + height * part;
            // Most places are far from any drawing. This takes much less time than asking.
            const near = boxes.some(
              (box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
            );
            if (!near) continue;
            for (const one of document.elementsFromPoint(x, y)) {
              if (one.matches(DRAWN)) {
                const drawing = one.closest('[class]')?.getAttribute('class');
                found.add(`${text.slice(0, 40)} × ${String(drawing)}`);
              }
              // Whatever is under a plain color can't be seen.
              if (/^rgb\(|^oklch\([^/]+$/.test(getComputedStyle(one).backgroundColor)) break;
            }
          }
        }
      }
    }
    // Only this one. A test may have put others there, to try something out.
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== sheet);
    return [...found];
  });
}

/**
 * How many separate pieces something looks like, on the plain color at its top left corner. What has a
 * closed edge around it is one piece, with everything inside.
 */
export async function pieces(drawing: Locator): Promise<number> {
  const picture = (await drawing.screenshot()).toString('base64');
  return drawing.page().evaluate(async (picture) => {
    const bytes = Uint8Array.from(atob(picture), (one) => one.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const { width, height } = image;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [width, height];
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context === null) throw new Error('no canvas');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    const plain = (at: number) =>
      [0, 1, 2].every((part) => Math.abs((data[at * 4 + part] ?? 0) - (data[part] ?? 0)) <= 12);

    const seen = new Uint8Array(width * height);
    /** Marks everything that can be reached from a place, and says how much that is. */
    const spread = (from: number, into: (at: number) => boolean) => {
      let size = 0;
      const next = [from];
      seen[from] = 1;
      for (let at = next.pop(); at !== undefined; at = next.pop()) {
        size++;
        for (const by of [-width, -1, 1, width]) {
          const to = at + by;
          if (to < 0 || to >= seen.length || Math.abs((to % width) - (at % width)) > 1) continue;
          if (seen[to] === 1 || !into(to)) continue;
          seen[to] = 1;
          next.push(to);
        }
      }
      return size;
    };
    // First what is around it, from every side.
    for (let at = 0; at < seen.length; at++) {
      const side = at % width === 0 || at % width === width - 1;
      if ((side || at < width || at >= seen.length - width) && seen[at] === 0 && plain(at)) {
        spread(at, plain);
      }
    }
    let count = 0;
    for (let at = 0; at < seen.length; at++) {
      // A few pixels are only the soft edge of something.
      if (seen[at] === 0 && spread(at, () => true) > 12) count++;
    }
    return count;
  }, picture);
}

/**
 * How much of two pictures of one thing is clearly different, in squares of eight by eight pixels.
 * Browsers smooth the edges of letters and drawings that move differently, and that doesn't count.
 * What isn't at a whole pixel can be a pixel larger or lower in one of them, so they are lined up.
 */
export async function differentParts(page: Page, one: Buffer, other: Buffer): Promise<number> {
  return page.evaluate(
    async (pictures) => {
      const [first, second] = await Promise.all(
        pictures.map(async (picture) => {
          const bytes = Uint8Array.from(atob(picture), (one) => one.charCodeAt(0));
          const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = document.createElement('canvas');
          [canvas.width, canvas.height] = [image.width, image.height];
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (context === null) throw new Error('no canvas');
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height);
        }),
      );
      if (first === undefined || second === undefined) return NaN;
      const width = Math.min(first.width, second.width);
      const height = Math.min(first.height, second.height);
      if (Math.max(first.width, second.width) > width + 1) return NaN;
      if (Math.max(first.height, second.height) > height + 1) return NaN;
      const compare = (lower: number) => {
        let count = 0;
        for (let top = 8; top + 16 <= height; top += 8) {
          for (let left = 0; left + 8 <= width; left += 8) {
            const apart = [0, 1, 2].map((color) => {
              let sum = 0;
              for (let y = top; y < top + 8; y++) {
                for (let x = left; x < left + 8; x++) {
                  const at = (picture: ImageData, row: number) =>
                    picture.data[(row * picture.width + x) * 4 + color] ?? 0;
                  sum += at(first, y) - at(second, y + lower);
                }
              }
              return Math.abs(sum / 64);
            });
            if (Math.max(...apart) > 40) count++;
          }
        }
        return count;
      };
      return Math.min(...[-1, 0, 1].map(compare));
    },
    [one.toString('base64'), other.toString('base64')],
  );
}

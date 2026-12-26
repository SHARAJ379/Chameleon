import type { TextRun } from './render.ts';

export type TextFormat = 'txt' | 'md';

/**
 * Scripts of India and Southeast Asia. PDFs often keep their real letters in a form that pdf.js
 * doesn't read, so some can be lost.
 */
export const SHAPED_SCRIPTS =
  /[\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Lao}\p{Script=Tibetan}\p{Script=Myanmar}\p{Script=Khmer}]/u;

/**
 * pdf.js can put a space where it couldn't read a letter. Before a comma or a stop, after a letter of
 * those scripts, such a space is never meant.
 */
const STRAY_SPACE = new RegExp(`(?<=${SHAPED_SCRIPTS.source}) +(?=[,.;:!?])`, 'gu');

interface Line {
  text: string;
  y: number;
  size: number;
  x: number;
}

/** Pieces on the same baseline, left to right, become a line. */
function lines(runs: readonly TextRun[]): Line[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const out: { runs: TextRun[]; y: number }[] = [];
  for (const run of sorted) {
    const last = out.at(-1);
    if (last && Math.abs(last.y - run.y) <= Math.max(2, run.size * 0.4)) last.runs.push(run);
    else out.push({ runs: [run], y: run.y });
  }
  const made = out.map(({ runs: parts, y }) => {
    parts.sort((a, b) => a.x - b.x);
    let text = '';
    let end = 0;
    for (const part of parts) {
      // A gap wider than a space between two pieces needs a space of its own.
      if (text !== '' && part.x - end > part.size * 0.15 && !text.endsWith(' ')) text += ' ';
      text += part.text;
      end = part.x + part.width;
    }
    const size = Math.max(...parts.map((part) => part.size));
    return { text: text.replace(STRAY_SPACE, '').trim(), y, size, x: parts[0]?.x ?? 0 };
  });
  // Spaces alone are not a line of the document.
  return made.filter((line) => line.text !== '');
}

const BULLET = /^[•◦▪▫●○■□‣⁃·–—*-]\s+/;
const NUMBERED = /^(\d{1,3}[.)]|[a-zA-Z][.)])\s+/;

/** The commonest letter height, which is the body text. */
function bodySize(all: readonly Line[]): number {
  const counts = new Map<number, number>();
  for (const line of all) {
    const key = Math.round(line.size * 2) / 2;
    counts.set(key, (counts.get(key) ?? 0) + line.text.length);
  }
  let best = 12;
  let most = -1;
  for (const [size, count] of counts) {
    if (count > most) {
      best = size;
      most = count;
    }
  }
  return best;
}

export interface Extracted {
  text: string;
  /** Pages with no text, from 1. */
  empty: number[];
  characters: number;
}

/** Turns the text of every page into one document. Markdown structure is a best guess. */
export function layoutText(pages: readonly (readonly TextRun[])[], format: TextFormat): Extracted {
  const perPage = pages.map(lines);
  const body = bodySize(perPage.flat());
  // The biggest heading size is level 1, the next is level 2, and so on.
  const headingSizes = [
    ...new Set(
      perPage
        .flat()
        .filter((line) => line.size / body >= 1.15 && line.text.length < 120)
        .map((line) => Math.round(line.size)),
    ),
  ].sort((a, b) => b - a);
  const empty: number[] = [];
  let characters = 0;
  const out: string[] = [];

  perPage.forEach((page, index) => {
    if (page.length === 0) {
      empty.push(index + 1);
      out.push('');
      return;
    }
    const blocks: string[] = [];
    const listLike = (block: string | undefined) =>
      block !== undefined && /^(- |\d{1,3}[.)] )/.test(block);
    let paragraph: string[] = [];
    const flush = () => {
      if (paragraph.length > 0) blocks.push(paragraph.join(format === 'md' ? ' ' : '\n'));
      paragraph = [];
    };
    let previous: Line | null = null;
    for (const line of page) {
      characters += line.text.replaceAll(/\s/g, '').length;
      const gap = previous === null ? 0 : previous.y - line.y;
      // A gap much bigger than the line height starts a new paragraph.
      const apart = previous !== null && gap > Math.max(previous.size, line.size) * 1.7;
      const ratio = line.size / body;
      const heading = format === 'md' && ratio >= 1.15 && line.text.length < 120;
      const item = BULLET.test(line.text) || NUMBERED.test(line.text);
      if (apart || heading || item || (previous !== null && previous.size / body >= 1.15)) flush();
      if (heading) {
        const level = Math.min(4, headingSizes.indexOf(Math.round(line.size)) + 1);
        blocks.push(`${'#'.repeat(Math.max(1, level))} ${line.text}`);
      } else if (format === 'md' && BULLET.test(line.text)) {
        blocks.push(`- ${line.text.replace(BULLET, '')}`);
      } else if (item) {
        blocks.push(line.text);
      } else {
        paragraph.push(line.text);
      }
      previous = line;
    }
    flush();
    // List items sit on lines of their own, so they stay tight.
    let joined = '';
    blocks.forEach((block, at) => {
      const before = blocks[at - 1];
      joined +=
        at === 0 ? block : listLike(before) && listLike(block) ? `\n${block}` : `\n\n${block}`;
    });
    out.push(joined);
  });

  const divider = format === 'md' ? '\n\n---\n\n' : '\n\n\f\n\n';
  return { text: `${out.join(divider).trim()}\n`, empty, characters };
}

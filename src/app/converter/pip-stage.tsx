import { useDeferredValue, useEffect, useRef } from 'react';
import { useAppearance, type Skin, type Worn } from '@/ui/appearance.ts';
import { PipMotion, type Point } from '@/ui/mascot/pip-motion.ts';
import { Pip } from '@/ui/mascot/pip.tsx';
import { offerCard } from './file-tree.tsx';
import { useConverter } from './store.ts';

/** The Pip on the page, for the drop zone below to talk to. */
let motion: PipMotion | null = null;

const SKIN_OF: Readonly<Record<string, Skin>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

/**
 * The color of a file that is on its way in, so that swallowing it is a visible change to the color
 * of what will come out. Pale if the two are the same, or if the browser doesn't say what it is.
 */
function colorOf(type: string | undefined): Worn {
  const skin = SKIN_OF[type ?? ''];
  return skin === undefined || skin === useAppearance.getState().skin ? 'pale' : skin;
}

const { wear } = useAppearance.getState();

/** A file is held over the page here. */
export function watchFile(at: Point, type: string | undefined): void {
  wear(colorOf(type));
  motion?.look(at);
}

/** It was taken away again. */
export function fileGone(): void {
  wear(null);
  motion?.look(null);
}

/** Files were let go, or picked, here. Only for show: they have been added already. */
export function catchFile(at: Point, type: string | undefined): void {
  if (motion === null) {
    wear(null);
    return;
  }
  wear(colorOf(type));
  motion.catch(at, () => {
    wear(null);
  });
}

/** Whether the cloud has been here. It comes once each time that the site is opened. */
let clouded = false;

/** Pip, holding the top edge of whatever comes right after this, and catching files. */
export function PipStage() {
  const drawing = useRef<SVGSVGElement>(null);
  const cloud = useRef<HTMLSpanElement>(null);
  const skin = useAppearance((state) => state.skin);
  // Just after the panel, so that no single frame has to recolor both.
  const worn = useDeferredValue(useAppearance((state) => state.worn));

  useEffect(() => {
    if (drawing.current === null) return;
    const mine = new PipMotion(drawing.current);
    motion = mine;
    if (cloud.current !== null && !clouded && useConverter.getState().items.length === 0) {
      mine.invite(cloud.current, () => {
        clouded = true;
      });
    }
    mine.feed(offerCard);
    return () => {
      mine.destroy();
      motion = null;
      wear(null);
    };
  }, []);

  return (
    <div className="pip-stage" data-testid="pip" data-skin={worn ?? undefined}>
      <Pip ref={drawing} skin={worn === null || worn === 'pale' ? skin : worn} />
      <span ref={cloud} className="pip-cloud" aria-hidden="true">
        <UploadCloud />
      </span>
    </div>
  );
}

/** What this site doesn't do, as something to eat. */
function UploadCloud() {
  return (
    <svg
      viewBox="0 0 120 84"
      fill="none"
      stroke="#10231b"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        fill="#fff"
        d="M32 74C14 74 6 62 6 51C6 39 15 31 26 31C28 16 41 6 56 6C71 6 82 15 86 28C102 27 114 37 114 51C114 65 103 74 90 74Z"
      />
      <path d="M60 62V36M48 46L60 34L72 46" />
    </svg>
  );
}

/**
 * A small Pip on top of the first file, beside the Convert button. The big one has scrolled away by
 * the time that a conversion is done, so this is the one that shows how it went.
 */
export function PipResult() {
  const drawing = useRef<SVGSVGElement>(null);
  const skin = useAppearance((state) => state.skin);
  // Just after the files, so that no single frame has to draw both. Its place is kept until then.
  const drawn = useDeferredValue(true, false);

  useEffect(() => {
    if (drawing.current === null) return;
    const mine = new PipMotion(drawing.current);
    // Whether the last thing to happen to a file was that it finished, and not that it was cancelled.
    let finished = false;
    const stop = useConverter.subscribe((now, before) => {
      if (now.items !== before.items) {
        const old = new Map(before.items.map(({ id, status }) => [id, status]));
        for (const { id, status } of now.items) {
          if (status !== old.get(id)) finished = status === 'done' || status === 'failed';
        }
      }
      if (!before.busy || now.busy || !finished || now.items.length === 0) return;
      mine.react(now.items.some(({ status }) => status === 'failed') ? 'error' : 'success');
    });
    return () => {
      stop();
      mine.destroy();
    };
  }, [drawn]);

  return (
    <div className="pip-stage pip-small" data-testid="pip-result">
      {drawn && <Pip ref={drawing} skin={skin} />}
    </div>
  );
}

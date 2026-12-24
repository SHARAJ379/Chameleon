import { useEffect, useRef, useState } from 'react';
import { isPdf } from '@/engine/pdf/build.ts';
import type { Size } from '@/engine/image/raster.ts';
import type { Found } from '@/engine/metadata.ts';
import type { PdfSource } from '@/engine/pdf/types.ts';
import { remedyFor } from '../converter/retry.ts';
import { preparePdf, runPdf } from './runner.ts';

export type PdfFile = PdfSource & {
  id: string;
  isPdf: boolean;
  pages: number;
  /** Each page's size as shown, in points. */
  sizes: readonly Size[];
  /** The hidden details it carries. */
  found: readonly Found[];
} & (
    | { status: 'checking' }
    | { status: 'ready' }
    | { status: 'locked'; message: string }
    | {
        status: 'error';
        message: string;
        /** Whether the same file could open next time. */ again: boolean;
      }
  );

let nextId = 0;

/** The files a tool works on. Each PDF is opened once to count its pages and find locks. */
export function useFiles({ single = false }: { single?: boolean } = {}) {
  const [files, setFiles] = useState<PdfFile[]>([]);
  const [ready, setReady] = useState(false);
  const tasks = useRef(new Set<() => void>());

  useEffect(() => {
    let left = false;
    // A failed load is reported by the job that needs it.
    void preparePdf()
      .catch(() => undefined)
      .finally(() => {
        if (!left) setReady(true);
      });
    const running = tasks.current;
    return () => {
      left = true;
      for (const cancel of running) cancel();
    };
  }, []);

  const set = (next: PdfFile) => {
    setFiles((all) => all.map((file) => (file.id === next.id ? next : file)));
  };

  const open = async (file: PdfFile) => {
    const task = runPdf({ kind: 'info', source: source(file) });
    tasks.current.add(task.cancel);
    const result = await task.result;
    tasks.current.delete(task.cancel);
    if (result === null) return;
    if (result.ok) {
      const { pages, sizes = [], found = [] } = result;
      set({ ...file, status: 'ready', pages, sizes, found });
    } else {
      const { code, message } = result;
      if (code === 'locked') set({ ...file, status: 'locked', message });
      else set({ ...file, status: 'error', message, again: remedyFor(code) === 'again' });
    }
  };

  const add = async (added: readonly File[]) => {
    const next = await Promise.all(
      (single ? added.slice(0, 1) : added).map(async (file): Promise<PdfFile> => {
        const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
        const pdf = isPdf(head);
        const base = {
          id: String(++nextId),
          file,
          name: file.name,
          isPdf: pdf,
          pages: 1,
          sizes: [],
          found: [],
        };
        return { ...base, status: pdf ? 'checking' : 'ready' };
      }),
    );
    setFiles((all) => (single ? next : [...all, ...next]));
    for (const file of next) if (file.isPdf) void open(file);
  };

  return {
    files,
    ready,
    add: (added: Iterable<File>) => void add([...added]),
    unlock: (file: PdfFile, password: string) => {
      const next: PdfFile = { ...file, password, status: 'checking' };
      set(next);
      void open(next);
    },
    retry: (file: PdfFile) => {
      const next: PdfFile = { ...file, status: 'checking' };
      set(next);
      void open(next);
    },
    remove: (id: string) => {
      setFiles((all) => all.filter((file) => file.id !== id));
    },
    reorder: setFiles,
  };
}

export function source({ file, name, password }: PdfSource): PdfSource {
  return password === undefined ? { file, name } : { file, name, password };
}

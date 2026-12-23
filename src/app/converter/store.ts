import { create } from 'zustand';
import { limitsFor, OUTPUTS } from '@/engine/registry.ts';
import { detectFormat } from '@/engine/image/inspect.ts';
import { modulesFor } from '@/engine/image/wasm.ts';
import type { ImageOptions, InputFormat, Result } from '@/engine/types.ts';
import { useAppearance } from '@/ui/appearance.ts';
import { Pool } from '@/workers/pool.ts';
import { startRun } from '../activity.ts';
import { outputName } from './names.ts';
import { isWorthTrying, remedyFor, type Remedy } from './retry.ts';
import { loadModules } from './wasm-files.ts';

/** The format lives with the page's color, so it isn't repeated here. */
export type Settings = Omit<ImageOptions, 'format'>;

export type Item = {
  id: string;
  file: File;
  /** Read from the first bytes of the file, not from its name. Null until then, or if unknown. */
  format: InputFormat | null;
  inputUrl: string;
} & (
  | { status: 'added' }
  | { status: 'waiting' }
  | { status: 'working'; progress: number }
  | { status: 'done'; result: Result; name: string; url: string; previewUrl: string | null }
  | { status: 'failed'; message: string; remedy: Remedy }
);

interface Converter {
  items: Item[];
  settings: Settings;
  /** True from the moment Convert is chosen until the last file is finished. */
  busy: boolean;
  /** How many loads of codecs are under way. */
  loading: number;
  /** Whether the settings were opened or folded. Null until then. Never saved on the device. */
  settingsOpen: boolean | null;
  addFiles: (files: Iterable<File>) => void;
  change: (settings: Partial<Settings>) => void;
  showSettings: (open: boolean) => void;
  remove: (id: string) => void;
  clear: () => void;
  convert: () => Promise<void>;
  cancel: (id?: string) => void;
  zip: () => Promise<Blob>;
}

const DEFAULTS: Settings = {
  quality: 80,
  targetBytes: null,
  allowShrink: true,
  sizing: 'free',
  resize: { mode: 'none' },
  color: 'original',
  brightness: 0,
  contrast: 0,
  keepMetadata: false,
};

const nav = navigator as Navigator & { deviceMemory?: number };
export const LIMITS = limitsFor(nav.deviceMemory);

/** Each worker can need hundreds of megabytes, so there are only a few. */
const WORKERS = Math.max(
  1,
  Math.min((navigator.hardwareConcurrency || 2) - 1, nav.deviceMemory === 8 ? 3 : 2),
);

let pool: Pool | null = null;
const getPool = () =>
  (pool ??= new Pool(
    WORKERS,
    () =>
      new Worker(new URL('../../workers/convert.worker.ts', import.meta.url), { type: 'module' }),
  ));

let endRun: (() => void) | null = null;

/** Counts up when files are cleared or cancelled, so that a slow start knows to give up. */
let generation = 0;
let nextId = 0;

export const useConverter = create<Converter>()((set, get) => {
  const update = (id: string, change: (item: Item) => Item) => {
    set(({ items }) => ({ items: items.map((item) => (item.id === id ? change(item) : item)) }));
  };

  /** Loads what the files need ahead of time, so that converting needs no requests. */
  const preload = async () => {
    const formats = get().items.map((item) => item.format);
    if (formats.length === 0) return;
    const output = useAppearance.getState().skin;
    set(({ loading }) => ({ loading: loading + 1 }));
    try {
      await loadModules(formats.flatMap((format) => modulesFor(format ?? 'gif', output)));
      await getPool().prepare();
    } catch {
      // Converting tries again, and says what went wrong.
    } finally {
      set(({ loading }) => ({ loading: loading - 1 }));
    }
  };

  // A new output format makes the old results out of date, like any other setting.
  useAppearance.subscribe((state, previous) => {
    if (state.skin === previous.skin) return;
    get().change({});
    void preload();
  });

  const finish = () => {
    if (get().items.some((item) => item.status === 'waiting' || item.status === 'working')) return;
    endRun?.();
    endRun = null;
    set({ busy: false });
  };

  return {
    items: [],
    settings: DEFAULTS,
    busy: false,
    loading: 0,
    settingsOpen: null,

    addFiles: (files) => {
      const added: Item[] = [...files].map((file) => ({
        id: String(++nextId),
        file,
        format: null,
        inputUrl: URL.createObjectURL(file),
        status: 'added',
      }));
      set(({ items }) => ({ items: [...items, ...added] }));
      set(({ loading }) => ({ loading: loading + 1 }));
      const identify = added.map(async ({ id, file }) => {
        const head = await file.slice(0, 256).arrayBuffer();
        const format = detectFormat(new Uint8Array(head));
        update(id, (item) => ({ ...item, format }));
      });
      void Promise.allSettled(identify)
        .then(preload)
        .finally(() => {
          set(({ loading }) => ({ loading: loading - 1 }));
        });
    },

    // Old results no longer match the settings, so they go back to being unconverted.
    change: (change) => {
      set(({ settings, items }) => ({
        settings: { ...settings, ...change },
        items: items.map(reset),
      }));
    },

    showSettings: (open) => {
      set({ settingsOpen: open });
    },

    remove: (id) => {
      const item = get().items.find((each) => each.id === id);
      if (item === undefined) return;
      set(({ items }) => ({ items: items.filter((each) => each.id !== id) }));
      pool?.cancel(id);
      release(item);
      finish();
    },

    clear: () => {
      const { items } = get();
      generation++;
      set({ items: [] });
      for (const item of items) {
        pool?.cancel(item.id);
        release(item);
      }
      finish();
    },

    convert: async () => {
      if (get().busy) return;
      const started = ++generation;
      const options: ImageOptions = {
        ...get().settings,
        format: useAppearance.getState().skin,
      };
      const todo = get().items.filter(isWorthTrying);
      if (todo.length === 0) return;
      set(({ items }) => ({
        busy: true,
        items: items.map((item) =>
          isWorthTrying(item) ? { ...base(item), status: 'waiting' as const } : item,
        ),
      }));

      // Everything is loaded first, so that nothing is requested while files are being converted.
      const workers = getPool();
      const prepared = await Promise.all(
        todo.map(async ({ id, file }) => {
          const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
          const format = detectFormat(head);
          try {
            // An unknown file still goes to a worker, which explains what's wrong with it.
            const modules = await loadModules(modulesFor(format ?? 'gif', options.format));
            return { id, file, format, modules };
          } catch {
            update(id, (item) => ({
              ...base(item),
              status: 'failed',
              message: 'Part of the app couldn’t be loaded. Check your connection, then try again.',
              remedy: 'again',
            }));
            return null;
          }
        }),
      );
      await workers.prepare();
      if (started !== generation) return;
      endRun = startRun();

      for (const entry of prepared) {
        // Skips files that were removed while loading.
        if (entry === null || !get().items.some((item) => item.id === entry.id)) continue;
        const { id, file, modules } = entry;
        workers.run(id, {
          request: { type: 'convert', input: file, options, modules, limits: LIMITS },
          onStart: () => {
            update(id, (item) => ({ ...base(item), status: 'working', progress: 0 }));
          },
          onProgress: ({ stage, fraction }) => {
            const progress = OVERALL[stage][0] + OVERALL[stage][1] * fraction;
            update(id, (item) => (item.status === 'working' ? { ...item, progress } : item));
          },
          onDone: (result) => {
            update(id, (item) => {
              if (result === null) return { ...base(item), status: 'added' };
              if (!result.ok) {
                const { code, message } = result;
                return { ...base(item), status: 'failed', message, remedy: remedyFor(code) };
              }
              const taken = new Set(
                get().items.flatMap((other) =>
                  other.status === 'done' ? [other.name.toLowerCase()] : [],
                ),
              );
              return {
                ...base(item),
                status: 'done',
                result,
                name: outputName(item.file.name, OUTPUTS[result.format].extension, taken),
                url: URL.createObjectURL(result.blob),
                previewUrl: result.preview === null ? null : URL.createObjectURL(result.preview),
              };
            });
            finish();
          },
        });
      }
      finish();
    },

    cancel: (id) => {
      if (id !== undefined) {
        pool?.cancel(id);
        return;
      }
      generation++;
      // Waiting files first, so that none of them starts as running ones stop.
      const active = get().items.filter((item) => item.status !== 'done');
      for (const item of [...active].reverse()) pool?.cancel(item.id);
      set(({ items }) => ({
        items: items.map((item) =>
          item.status === 'waiting' || item.status === 'working'
            ? { ...base(item), status: 'added' as const }
            : item,
        ),
      }));
      finish();
    },

    zip: () =>
      getPool().zip(
        get().items.flatMap((item) =>
          item.status === 'done' ? [{ name: item.name, blob: item.result.blob }] : [],
        ),
      ),
  };
});

/** Where each stage sits in a file's progress bar: its start and its share. */
const OVERALL = {
  opening: [0.05, 0.25],
  adjusting: [0.3, 0.1],
  saving: [0.4, 0.45],
  checking: [0.85, 0.15],
} as const;

function base({ id, file, format, inputUrl }: Item) {
  return { id, file, format, inputUrl };
}

function reset(item: Item): Item {
  if (item.status !== 'done' && item.status !== 'failed') return item;
  // No setting can help this one, so it keeps saying why.
  if (item.status === 'failed' && item.remedy === 'none') return item;
  if (item.status === 'done') revoke(item.url, item.previewUrl);
  return { ...base(item), status: 'added' };
}

function release(item: Item): void {
  revoke(item.inputUrl);
  if (item.status === 'done') revoke(item.url, item.previewUrl);
}

function revoke(...urls: (string | null)[]): void {
  for (const url of urls) if (url !== null) URL.revokeObjectURL(url);
}

import { create } from 'zustand';

/** When files were being worked on, for the privacy panel. The last end may be null. */
export const useActivity = create<{ runs: { start: number; end: number | null }[] }>()(() => ({
  runs: [],
}));

export function startRun(): () => void {
  const run = { start: performance.now(), end: null as number | null };
  useActivity.setState(({ runs }) => ({ runs: [...runs, run] }));
  return () => {
    useActivity.setState(({ runs }) => ({
      runs: runs.map((each) => (each === run ? { ...run, end: performance.now() } : each)),
    }));
  };
}

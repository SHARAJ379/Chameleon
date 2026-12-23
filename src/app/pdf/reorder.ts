/** Where an arrow key takes the item at `index`, in a list or a grid. The same place at the ends. */
export function targetOf(key: string, index: number, count: number, columns: number): number {
  const steps: Partial<Record<string, number>> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -Math.max(1, columns),
    ArrowDown: Math.max(1, columns),
  };
  const to = index + (steps[key] ?? 0);
  return to < 0 || to >= count ? index : to;
}

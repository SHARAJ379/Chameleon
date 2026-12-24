import type { Preset } from './types.ts';

const month = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * Which year or cycle of its exam a preset is for, from its name: "NEET UG 2026 photo" or "IBPS SO
 * (CRP SPL-XVI) photo". Some official pages state none. Then it is when the rules were last checked.
 */
export function cycleOf({ name, lastVerified }: Preset): string {
  // What is in brackets at the very end says which kind of photo it is, not which year.
  const [, year, cycle] = /\b(20\d\d)\b|\((.+?)\) \S/.exec(name) ?? [];
  return year ?? cycle ?? `checked ${month.format(new Date(lastVerified))}`;
}

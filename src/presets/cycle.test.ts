import { expect, test } from 'vitest';
import { cycleOf } from './cycle.ts';
import { PRESETS } from './index.ts';

const of = (id: string) => {
  const preset = PRESETS.find((each) => each.id === id);
  if (preset === undefined) throw new Error(`no preset ${id}`);
  return cycleOf(preset);
};

test('the year or cycle is the one in the preset’s name', () => {
  expect(of('neet-ug-photo')).toBe('2026');
  expect(of('jee-main-photo')).toBe('2027');
  expect(of('jee-main-certificate')).toBe('2027');
  expect(of('ibps-photo')).toBe('CRP SPL-XVI');
  expect(of('ibps-thumb')).toBe('CRP SPL-XVI');
});

test('no year in a name is ever left out', () => {
  for (const preset of PRESETS) {
    const year = /\b20\d\d\b/.exec(preset.name)?.[0];
    if (year !== undefined) expect(cycleOf(preset), preset.name).toBe(year);
  }
});

test('where the official page states none, it says when the rules were checked', () => {
  expect(of('upsc-photo')).toBe('checked Dec 2026');
  expect(of('passport-india-photo')).toBe('checked Dec 2026');
});

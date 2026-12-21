import { describe, expect, test } from 'vitest';
import { CATEGORIES, search, TOOLS } from './tools.ts';

describe('the tool list', () => {
  test('has no two tools at one address or with one name', () => {
    expect(new Set(TOOLS.map((tool) => tool.path)).size).toBe(TOOLS.length);
    expect(new Set(TOOLS.map((tool) => tool.name)).size).toBe(TOOLS.length);
  });

  test('puts every tool in one of the five categories, and fills each', () => {
    for (const tool of TOOLS) expect(CATEGORIES).toContain(tool.category);
    for (const category of CATEGORIES) {
      expect(TOOLS.some((tool) => tool.category === category)).toBe(true);
    }
  });

  test('has Remove, Extract and Organize as separate entries', () => {
    const names = TOOLS.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining(['Remove pages', 'Extract pages', 'Organize pages']),
    );
  });
});

describe('searching', () => {
  const names = (query: string) => search(TOOLS, query).map((tool) => tool.name);

  test('finds a tool by its name or by other words for it', () => {
    expect(names('merge')).toContain('Merge PDF');
    expect(names('password')).toEqual(expect.arrayContaining(['Protect PDF', 'Unlock PDF']));
    expect(names('gps')).toContain('Hidden details cleaner');
    expect(names('NEET')).toContain('Exam and form presets');
  });

  test('needs every word to match', () => {
    expect(names('pdf text')).toEqual(['PDF to text']);
  });

  test('finds all of a category by its name', () => {
    expect(names('security').sort()).toEqual(
      TOOLS.filter((tool) => tool.category === 'Security')
        .map((tool) => tool.name)
        .sort(),
    );
  });

  test('shows everything for an empty search, and nothing for nonsense', () => {
    expect(names('  ')).toHaveLength(TOOLS.length);
    expect(names('zzzzqq')).toEqual([]);
  });
});

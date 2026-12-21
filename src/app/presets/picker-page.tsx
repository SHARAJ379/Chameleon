import { useState } from 'react';
import { Link } from 'react-router';
import { PRESETS } from '@/presets/index.ts';
import { ToolPage } from '../pdf/tool-page.tsx';
import { CycleNote, Verified } from './common.tsx';

export function PickerPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const categories = [...new Set(PRESETS.map((preset) => preset.category))];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = PRESETS.filter((preset) => {
    const text =
      `${preset.name} ${preset.body} ${preset.category} ${preset.document}`.toLowerCase();
    return (
      (category === '' || preset.category === category) && words.every((w) => text.includes(w))
    );
  });

  return (
    <ToolPage
      title="Exam and form presets"
      intro="Pick the form, drop your file, and see whether it meets the rules."
    >
      <CycleNote />
      <div className="flex flex-wrap gap-4">
        <label className="flex min-w-0 flex-1 flex-col gap-1 font-semibold">
          Search
          <input
            type="search"
            className="field"
            value={query}
            placeholder="Try “NEET signature”"
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Category
          <select
            className="field"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
            }}
          >
            <option value="">All</option>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <p>
        Printing photos on paper?{' '}
        <Link className="focus-ring underline" to="/passport">
          Make a passport photo sheet
        </Link>
        .
      </p>
      {found.length === 0 && <p role="status">No preset matches that.</p>}
      {categories.map((name) => {
        const group = found.filter((preset) => preset.category === name);
        if (group.length === 0) return null;
        return (
          <section key={name} aria-label={name} className="flex flex-col gap-3">
            <h2 className="text-2xl">{name}</h2>
            <ul className="grid gap-3 md:grid-cols-2">
              {group.map((preset) => (
                <li
                  key={preset.id}
                  className="leaf-sm flex flex-col gap-1 border-2 border-border p-4"
                >
                  <Link
                    to={`/presets/${preset.id}`}
                    className="focus-ring text-lg font-bold underline"
                  >
                    {preset.name}
                  </Link>
                  <Verified source={preset.source} lastVerified={preset.lastVerified} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </ToolPage>
  );
}

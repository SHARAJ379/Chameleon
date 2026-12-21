import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { Button } from '@/ui/primitives/button.tsx';
import { CATEGORIES, search, TOOLS } from './tools.ts';

/** All the tools, by category, with a search. Closed until asked for, so the home page stays clear. */
export function ToolMenu() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const panel = useId();
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const found = search(TOOLS, query);
  const current = TOOLS.find((tool) => `/${tool.path}` === pathname);

  return (
    <nav
      aria-label="Tools"
      className="pb-3"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button
          ref={button}
          variant="ghost"
          className="border-2 border-border"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => {
            setOpen(!open);
          }}
        >
          All tools <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : ''} />
        </Button>
        {current !== undefined && !open && (
          <span className="text-sm text-muted-foreground" aria-hidden="true">
            {current.category}: <b className="text-foreground">{current.name}</b>
          </span>
        )}
      </div>
      {open && (
        <div
          id={panel}
          className="leaf-sm mt-3 flex max-h-[70dvh] flex-col gap-5 overflow-y-auto border-2 border-border bg-background p-4"
        >
          <div role="search" className="relative max-w-md">
            <label className="sr-only" htmlFor={`${panel}-search`}>
              Search the tools
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id={`${panel}-search`}
              ref={input}
              type="search"
              className="field w-full pl-10"
              placeholder="Search: password, resize, sign…"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
            />
          </div>
          <p role="status" className="sr-only">
            {found.length === 0
              ? 'No tools match.'
              : `${String(found.length)} ${found.length === 1 ? 'tool' : 'tools'}`}
          </p>
          {found.length === 0 && <p>No tool matches “{query}”. Try fewer words.</p>}
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORIES.map((category) => {
              const tools = found.filter((tool) => tool.category === category);
              if (tools.length === 0) return null;
              return (
                <section key={category} aria-labelledby={`${panel}-${category}`}>
                  <h2 id={`${panel}-${category}`} className="mb-1 font-display text-xl font-bold">
                    {category}
                  </h2>
                  <ul className="flex flex-col">
                    {tools.map((tool) => (
                      <li key={tool.path}>
                        <NavLink
                          to={`/${tool.path}`}
                          end
                          onClick={() => {
                            setOpen(false);
                            setQuery('');
                          }}
                          className="focus-ring block rounded-md px-2 py-2 hover:bg-muted aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
                        >
                          <span className="block font-semibold">{tool.name}</span>
                          <span className="block text-sm opacity-80">{tool.about}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </nav>
  );
}

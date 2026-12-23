import { ChevronDown, FileText, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { REPO_URL } from '../links.ts';
import { CATEGORIES, TOOLS, type Tool } from '../tools.ts';
import { unbroken } from '../units.ts';
import { FAQ } from './faq.ts';
import { TOOL_ICONS } from './tool-icons.ts';

/** Everything on the home page below the converter. Its own chunk, so the converter comes first. */
export function More() {
  return (
    <div className="flex flex-col gap-16 pt-16 sm:gap-24 sm:pt-24">
      <HowItWorks />
      <ToolGrid />
      <Comparison />
      <Questions />
      <OpenSource />
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-4xl leading-none sm:text-5xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

const STEPS = [
  { title: 'Choose your files', text: 'Drop them in, or pick them from your device.' },
  {
    title: 'Your browser converts them',
    text: 'The work happens on your device, not on a server.',
  },
  { title: 'Download the result', text: 'It’s saved straight to your device.' },
];

function HowItWorks() {
  return (
    <Section id="how-heading" title="How it works">
      <ol className="mt-8 grid gap-8 md:grid-cols-3">
        {STEPS.map(({ title, text }, index) => (
          <li key={title} className="flex gap-4 md:flex-col">
            <span
              aria-hidden="true"
              className="leaf-sm flex size-12 shrink-0 items-center justify-center bg-primary font-display text-2xl font-extrabold text-primary-foreground"
            >
              {index + 1}
            </span>
            <div>
              <h3 className="font-display text-2xl leading-tight font-bold">{title}</h3>
              <p className="mt-1 max-w-[36ch]">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function ToolGrid() {
  return (
    <Section id="tools-heading" title="More than pictures">
      <div className="mt-8 flex flex-col gap-10">
        {CATEGORIES.map((category) => (
          <div key={category}>
            <h3 id={`tools-${category}`} className="font-display text-2xl font-bold">
              {category}
            </h3>
            <ul
              aria-labelledby={`tools-${category}`}
              className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
            >
              {TOOLS.filter((tool) => tool.category === category).map((tool) => (
                <li key={tool.path}>
                  <ToolCard tool={tool} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-6 text-muted-foreground">
        Find every tool under All tools, at the top of the page.
      </p>
    </Section>
  );
}

function ToolCard({ tool }: { tool: Tool }) {
  const Icon = TOOL_ICONS[tool.path] ?? FileText;
  const className =
    'leaf-sm focus-ring flex h-full gap-4 border-2 border-border p-4 hover:border-skin-ink';
  const content = (
    <>
      <Icon className="mt-0.5 size-7 shrink-0 text-skin-ink" aria-hidden="true" />
      <span className="flex min-w-0 flex-col">
        <span className="text-lg leading-snug font-semibold">{tool.name}</span>
        <span className="text-muted-foreground">{tool.about}</span>
        <span className="mt-auto flex items-center gap-1.5 pt-3 text-sm">
          <ShieldCheck className="size-4 shrink-0 text-skin-ink" aria-hidden="true" />
          Private, on your device
        </span>
      </span>
    </>
  );
  // The image converter is this page, so its card goes back up to it.
  return tool.path === '' ? (
    <a href="#drop-heading" className={className}>
      {content}
    </a>
  ) : (
    <Link to={`/${tool.path}`} className={className}>
      {content}
    </Link>
  );
}

const ROWS: readonly (readonly [what: string, typical: string, here: string])[] = [
  ['Your file', 'Sent to a server', 'Stays on your device'],
  ['Signup', 'Often, for larger files', 'Never'],
  ['Ads', 'Common', 'None'],
  ['Tracking', 'Common', 'No analytics or trackers'],
  ['File limits', 'Often capped unless you pay', '100 MB a file, free'],
  ['Offline', 'Usually not', 'Yes, after the first visit'],
];

function Comparison() {
  const cell = 'px-2 py-3 align-top sm:px-4';
  return (
    <Section id="compare-heading" title="Why not just upload it?">
      <table
        aria-labelledby="compare-heading"
        className="mt-8 w-full max-w-4xl table-fixed border-collapse text-left text-sm leading-snug sm:text-base"
      >
        <thead>
          <tr className="border-b-2 border-border">
            <td className="w-[24%]" />
            <th scope="col" className={`${cell} font-semibold`}>
              Typical upload-based converter
            </th>
            <th scope="col" className={`${cell} bg-primary font-bold text-primary-foreground`}>
              Chameleon
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([what, typical, here]) => (
            <tr key={what} className="border-b border-border">
              <th scope="row" className="py-3 pr-2 align-top font-semibold">
                {what}
              </th>
              <td className={`${cell} text-muted-foreground`}>{typical}</td>
              <td className={`${cell} bg-muted font-semibold`}>{unbroken(here)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function Questions() {
  return (
    <Section id="faq-heading" title="Questions">
      <div className="mt-6 max-w-4xl">
        {FAQ.map(({ question, answer, link }) => (
          <details key={question} className="group border-b-2 border-border">
            <summary className="focus-ring flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-semibold [&::-webkit-details-marker]:hidden">
              {question}
              <ChevronDown
                className="size-5 shrink-0 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <p className="max-w-[68ch] pb-5">
              {unbroken(answer)}
              {link !== undefined && (
                <>
                  {' '}
                  <a className="footer-link focus-ring" href={link.href}>
                    {link.label}
                  </a>
                </>
              )}
            </p>
          </details>
        ))}
      </div>
    </Section>
  );
}

const PROJECT_LINKS = [
  { href: REPO_URL, label: 'Source code' },
  { href: `${REPO_URL}/blob/main/LICENSE`, label: 'MIT license' },
  { href: `${REPO_URL}#%EF%B8%8F-roadmap`, label: 'Roadmap' },
  { href: `${REPO_URL}/blob/main/CONTRIBUTING.md`, label: 'How to contribute' },
];

function OpenSource() {
  return (
    <Section id="open-heading" title="Open source">
      <p className="mt-4 max-w-[60ch] text-lg">
        You don’t have to take our word for any of this. Read the code, check how it works, or help
        build what’s next.
      </p>
      <ul className="mt-4 flex flex-wrap gap-x-8">
        {PROJECT_LINKS.map(({ href, label }) => (
          <li key={label}>
            <a className="footer-link focus-ring inline-flex min-h-11 items-center" href={href}>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </Section>
  );
}

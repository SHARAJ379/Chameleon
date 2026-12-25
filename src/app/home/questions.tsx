import { ChevronDown } from 'lucide-react';
import { REPO_URL } from '../links.ts';
import { unbroken } from '../units.ts';
import { Limb, Perched } from './branch.tsx';
import { FAQ } from './faq.ts';
import { Ground } from './ground.tsx';
import './questions.css';

const PROJECT_LINKS = [
  { href: REPO_URL, label: 'Source code' },
  { href: `${REPO_URL}/blob/main/LICENSE`, label: 'MIT license' },
  { href: `${REPO_URL}#%EF%B8%8F-roadmap`, label: 'Roadmap' },
  { href: `${REPO_URL}/blob/main/CONTRIBUTING.md`, label: 'How to contribute' },
];

export function Questions() {
  return (
    <Ground id="faq-heading" color="pale" pattern="lines">
      <div className="questions">
        <div className="ground-head">
          <h2 id="faq-heading">Questions</h2>
        </div>
        <div className="faq">
          {FAQ.map(({ question, answer, link }) => (
            <details key={question} className="group">
              <summary className="focus-ring">
                {question}
                <ChevronDown
                  className="size-6 shrink-0 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p>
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
        <div className="beside-faq">
          <div className="pip-corner seat">
            <Perched
              pattern="lines"
              pose={{
                leftX: -0.7,
                leftY: -0.7,
                rightX: 0.5,
                rightY: 0.5,
                headTilt: 9,
                headX: 4,
                smile: 8,
                wide: 34,
                tail: 14,
              }}
            />
            <Limb />
          </div>
          <OpenSource />
        </div>
      </div>
    </Ground>
  );
}

function OpenSource() {
  return (
    <section aria-labelledby="open-heading" className="open-source">
      <h3 id="open-heading">Open source</h3>
      <p>
        You don’t have to take our word for any of this. Read the code, check how it works, or help
        build what’s next.
      </p>
      <ul>
        {PROJECT_LINKS.map(({ href, label }) => (
          <li key={label}>
            <a className="footer-link focus-ring inline-flex min-h-11 items-center" href={href}>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

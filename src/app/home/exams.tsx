import { CircleCheck, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { cycleOf } from '@/presets/cycle.ts';
import { PRESETS } from '@/presets/index.ts';
import { unbroken } from '../units.ts';
import { Limb, Perched } from './branch.tsx';
import './exams.css';
import { Face } from './face.tsx';
import { Ground } from './ground.tsx';

/** The exams on show, in this order, each with one of its presets. */
const SHOWN = (
  [
    ['NEET UG', 'neet-ug-photo'],
    ['JEE Main', 'jee-main-photo'],
    ['CUET UG', 'cuet-ug-photo'],
    ['SSC CGL', 'ssc-cgl-signature'],
    ['IBPS SO', 'ibps-photo'],
    ['UPSC', 'upsc-photo'],
    ['Passport', 'passport-india-photo'],
  ] as const
).flatMap(([exam, id]) => {
  const preset = PRESETS.find((each) => each.id === id);
  return preset === undefined ? [] : { exam, preset };
});

const EXAMPLE = PRESETS.find(({ id }) => id === 'ibps-photo');
/**
 * In kilobytes: what this preset made of the face below. It was saved as a JPG with a little grain,
 * which every camera adds and a drawing lacks.
 */
const RESULT = 27.9;

export function Exams() {
  return (
    <Ground id="exam-heading" color="avif" pattern="scales">
      <div className="exams">
        <div className="ground-head">
          <h2 id="exam-heading">The size the exam asks for</h2>
          <p>
            Pick your exam, place the crop, and get a file that follows its rules. {PRESETS.length}{' '}
            presets, each with its official source.
          </p>
          <ul className="exam-names">
            {SHOWN.map(({ exam, preset }) => (
              <li key={exam}>
                {exam} <span>{cycleOf(preset)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="pip-corner seat">
          <Perched
            pattern="scales"
            pose={{
              leftX: -0.95,
              leftY: 0.35,
              rightX: -0.8,
              rightY: 0.5,
              headTilt: -6,
              headX: -5,
              smile: 30,
              tail: -6,
            }}
          />
          <Limb />
        </div>
        <div className="exam-actions">
          <Link to="/presets" className="big-button focus-ring">
            See all presets
          </Link>
          <p className="exam-note">
            <TriangleAlert className="size-5 shrink-0 translate-y-0.5" aria-hidden="true" />
            Requirements change every cycle. Always confirm with the official notification.
          </p>
        </div>
        <div className="exam-example">
          <div className="exam-crop" aria-hidden="true">
            <svg viewBox="0 0 560 520" preserveAspectRatio="xMidYMin slice">
              <rect width="560" height="520" fill="#eef1ee" />
              <g transform="translate(80 20)">
                <Face />
              </g>
            </svg>
            <i>
              <b />
              <b />
              <b />
              <b />
            </i>
          </div>
          {EXAMPLE !== undefined && <Checklist preset={EXAMPLE} />}
        </div>
      </div>
    </Ground>
  );
}

function Checklist({ preset: { name, pixels, sizeKB } }: { preset: (typeof PRESETS)[number] }) {
  const { min = 0, max = 100 } = sizeKB ?? {};
  const checks = [
    ['Format: Pass.', 'JPG', ''],
    ['Dimensions: Pass.', `${String(pixels?.minWidth)}×${String(pixels?.minHeight)}`, ''],
    ['File size: Pass.', `${String(RESULT)} KB`, `(rule: ${String(min)}–${String(max)} KB)`],
    ['Color: Pass.', '', ''],
  ] as const;
  return (
    <div className="exam-checks">
      <p className="exam-checks-title">
        {/* What is in brackets stays in one piece. */}
        {name.split(/(\(.+?\))/).map((part) => (
          <span key={part} className={part.startsWith('(') ? 'whitespace-nowrap' : undefined}>
            {part}
          </span>
        ))}
      </p>
      {/* From nothing to 100 KB. */}
      <div className="exam-scale" aria-hidden="true">
        <i style={{ left: `${String(min)}%`, right: `${String(100 - max)}%` }} />
        <b style={{ left: `${String(RESULT)}%` }} />
        <span style={{ left: `${String(min)}%` }}>{min}</span>
        <span style={{ left: `${String(max)}%` }}>{unbroken(`${String(max)} KB`)}</span>
      </div>
      <ul>
        {checks.map(([label, value, rule]) => (
          <li key={label}>
            <CircleCheck className="size-5 shrink-0 translate-y-0.5" aria-hidden="true" />
            <span>
              <b>{label}</b> {unbroken(value)} <small>{unbroken(rule)}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

import { unbroken } from '../units.ts';
import { Limb, Perched } from './branch.tsx';
import { Garden, PhotoCard } from './garden.tsx';
import { Ground } from './ground.tsx';
import { Traveler } from './traveler.tsx';
import './why-not-upload.css';

const TYPICAL = 'Typical upload-based converter';

const ROWS: readonly (readonly [what: string, typical: string, here: string])[] = [
  ['Your file', 'Sent to a server', 'Stays on your device'],
  ['Signup', 'Often, for larger files', 'Never'],
  ['Ads', 'Common', 'None'],
  ['Tracking', 'Common', 'No analytics or trackers'],
  ['File limits', 'Often capped unless you pay', '100 MB a file, free'],
  ['Offline', 'Usually not', 'Yes, after the first visit'],
];

export function WhyNotUpload() {
  return (
    <Ground id="compare-heading" color="webp">
      <div className="ground-head">
        <h2 id="compare-heading">Why not just upload it?</h2>
      </div>
      <div className="lanes">
        <div className="lane lane-away">
          <Traveler />
          <p className="lane-who">{TYPICAL}</p>
          <div className="lane-scene" aria-hidden="true">
            <Laptop />
            <div className="lane-road">
              <svg viewBox="0 0 600 150" preserveAspectRatio="none">
                <path d="M10 46H590M590 108H10" />
              </svg>
              <span className="lane-file">
                <svg viewBox="0 0 120 90">
                  <Garden />
                </svg>
              </span>
            </div>
            <Server />
          </div>
          <p className="lane-says">Sent to a server</p>
        </div>
        <div className="lane lane-home">
          <p className="lane-who">Chameleon</p>
          <div className="lane-scene seat" aria-hidden="true">
            <Perched
              pose={{
                leftX: -0.9,
                leftY: 0.25,
                rightX: -0.8,
                rightY: 0.4,
                headTilt: -5,
                smile: 30,
                wide: 54,
              }}
            >
              <PhotoCard className="photo-kept" />
            </Perched>
            <Limb />
          </div>
          <p className="lane-says">Stays on your device</p>
        </div>
      </div>
      <table aria-labelledby="compare-heading" className="compare">
        <thead>
          <tr>
            <td className="w-[24%]" />
            <th scope="col">{TYPICAL}</th>
            <th scope="col">Chameleon</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([what, typical, here]) => (
            <tr key={what}>
              <th scope="row">{what}</th>
              <td>{typical}</td>
              <td>{unbroken(here)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Ground>
  );
}

function Laptop() {
  return (
    <svg viewBox="0 0 200 130" className="lane-thing">
      <path
        d="M40 8H150Q164 8 164 22V96H26V22Q26 8 40 8Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M8 98H182Q178 118 162 118H22Q12 118 8 98Z" fill="currentColor" />
    </svg>
  );
}

function Server() {
  return (
    <svg viewBox="0 0 200 190" className="lane-thing">
      {[0, 1, 2].map((row) => (
        <g key={row} transform={`translate(22 ${String(28 + row * 50)})`}>
          <path
            d="M14 0H156V30Q156 44 142 44H0V14Q0 0 14 0Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <circle cx="22" cy="22" r="5" fill="currentColor" />
          <circle cx="40" cy="22" r="5" fill="currentColor" opacity="0.45" />
          <path d="M74 22h62" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}

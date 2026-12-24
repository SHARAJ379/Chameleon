import type { ReactNode } from 'react';
import { unbroken } from '../units.ts';
import { Limb, Perched, Tongue } from './branch.tsx';
import { PhotoCard } from './garden.tsx';
import { Ground } from './ground.tsx';
import './how-it-works.css';

/** The sizes are those of the photo in the README's demo. */
const STEPS: readonly { title: string; text: string; size?: string; scene: ReactNode }[] = [
  {
    title: 'Choose your files',
    text: 'Drop them in, or pick them from your device.',
    size: '7.2 MB',
    scene: (
      <>
        <PhotoCard className="photo-before" />
        <Perched
          pattern="blocks"
          pose={{
            open: 40,
            smile: 6,
            wide: 25,
            headX: -7,
            headTilt: -6,
            tilt: -3,
            leftX: -0.9,
            leftY: 0.1,
            rightX: -0.85,
            rightY: 0.2,
            tail: 10,
          }}
        >
          <Tongue />
        </Perched>
      </>
    ),
  },
  {
    title: 'Your browser converts them',
    text: 'The work happens on your device, not on a server.',
    scene: (
      <Perched
        pattern="ripple"
        className="eyes-shut"
        pose={{ shut: 1, smile: 13, wide: 36, headY: 8, squash: 0.05, gulp: 0.5 }}
      />
    ),
  },
  {
    title: 'Download the result',
    text: 'It’s saved straight to your device.',
    size: '597 KB',
    scene: (
      <>
        <Perched
          skin="webp"
          pose={{
            cheer: 1,
            y: -4,
            smile: 28,
            wide: 54,
            rightX: 0.75,
            rightY: -0.4,
            leftX: 0.5,
            leftY: -0.4,
            tail: 8,
          }}
        />
        <PhotoCard className="photo-after" />
      </>
    ),
  },
];

export function HowItWorks() {
  return (
    <Ground id="how-heading" color="jpg">
      <div className="ground-head">
        <h2 id="how-heading">How it works</h2>
        <p>{unbroken('A real one: a 7.2 MB photo goes in, and a 597 KB one comes out.')}</p>
      </div>
      <div className="story">
        <Limb />
        <ol>
          {STEPS.map(({ title, text, size, scene }) => (
            <li key={title}>
              <div className="scene">
                {scene}
                <Limb />
              </div>
              <div className="story-text">
                <h3>{title}</h3>
                <p>{text}</p>
                {size !== undefined && <p className="story-size">{unbroken(size)}</p>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Ground>
  );
}

import { describe, expect, it } from 'vitest';
import { EDGE, ERROR, frame, IDLE, mouthOf, SUCCESS, type Pose } from './pip-pose.ts';

const pose = (change: Partial<Pose>): Pose => ({ ...IDLE, ...change });

describe('frame', () => {
  it.each([
    ['at rest', IDLE],
    ['success', pose(SUCCESS)],
    ['error', pose(ERROR)],
  ])('draws every part with real numbers: %s', (_, value) => {
    const text = JSON.stringify(frame(value));
    expect(text).not.toMatch(/NaN|undefined|Infinity|e-\d/);
  });

  it('keeps the hands on the edge however the body leans', () => {
    const still = frame(IDLE);
    const leaning = frame(pose({ x: -20, tilt: -10, headTilt: -10, squash: 0.1 }));
    expect(leaning.leftFingers).toEqual(still.leftFingers);
    expect(leaning.rightFingers).toEqual(still.rightFingers);
    // Each finger starts above the edge and ends below it.
    for (const { d = '' } of [still.leftFingers, still.rightFingers]) {
      const heights = [...d.matchAll(/[\d.-]+ ([\d.-]+)/g)].map(([, y]) => Number(y));
      expect(Math.min(...heights)).toBeLessThan(EDGE);
      expect(Math.max(...heights)).toBeGreaterThan(EDGE);
    }
  });

  it('moves each eye alone', () => {
    const looking = frame(pose({ leftX: -1 }));
    expect(looking.leftPupil).not.toEqual(frame(IDLE).leftPupil);
    expect(looking.rightPupil).toEqual(frame(IDLE).rightPupil);
  });
});

describe('mouthOf', () => {
  it('is on the middle of the face at rest, and goes where the body and head go', () => {
    const still = mouthOf(IDLE);
    expect(still.x).toBeCloseTo(190);
    const moved = mouthOf(pose({ x: 10, y: 5, headX: 3, headY: 2 }));
    expect(moved.x - still.x).toBeCloseTo(13);
    expect(moved.y - still.y).toBeCloseTo(7);
    expect(mouthOf(pose({ tilt: -10 })).x).toBeLessThan(still.x);
  });
});

/*
 * Pip, drawn from numbers. A pose is a set of values, and `frame` turns them into SVG attributes, so
 * any pose can move smoothly into any other. Original artwork for this project.
 */

/** Room to spare on every side, so that no pose is cut off. */
export const VIEW = { x: -16, y: -28, width: 480, height: 428 };
/** The line that Pip holds on to, in the drawing's units. Only the fingers reach below it. */
export const EDGE = 372;
export const EYES = { left: { x: 108, y: 150 }, right: { x: 272, y: 150 } };

export interface Pose {
  /** The whole body, from where it meets the edge: sideways, down, tilt in degrees, and squash. */
  x: number;
  y: number;
  tilt: number;
  squash: number;
  headX: number;
  headY: number;
  headTilt: number;
  /** Where each eye looks, from -1 to 1. They are never tied to each other. */
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  pupil: number;
  /** 0 is open, 1 is closed in a happy arc. */
  shut: number;
  /** 0 is open, 1 is closed for a moment. */
  blink: number;
  /** The mouth: how far it curves up, how far it opens, and how wide it is. */
  smile: number;
  open: number;
  wide: number;
  tail: number;
  /** 0 holds the edge, 1 has both hands in the air. */
  cheer: number;
  /** A swallowed file on its way down: 0 to 1, and gone at either end. */
  gulp: number;
}

export const IDLE: Pose = {
  x: 0,
  y: 0,
  tilt: 0,
  squash: 0,
  headX: 0,
  headY: 0,
  headTilt: 0,
  leftX: 0,
  leftY: 0,
  rightX: 0,
  rightY: 0,
  pupil: 1,
  shut: 0,
  blink: 0,
  smile: 26,
  open: 0,
  wide: 50,
  tail: 0,
  cheer: 0,
  gulp: 0,
};

export const SUCCESS: Partial<Pose> = {
  y: -8,
  headY: -8,
  shut: 1,
  smile: 14,
  open: 52,
  wide: 56,
  tail: 15,
  cheer: 1,
};

export const ERROR: Partial<Pose> = {
  y: 10,
  squash: 0.05,
  headX: -4,
  headY: 14,
  headTilt: -7,
  leftX: -0.9,
  leftY: 0.7,
  rightX: 0.9,
  rightY: -0.7,
  pupil: 0.55,
  smile: -20,
  wide: 34,
  tail: 22,
};

/** How far down the head the mouth is. */
const MOUTH = 214;

const round = (value: number) => Math.round(value * 10) / 10;
const f = (...values: number[]) => values.map(round).join(' ');
const mix = (from: number, to: number, share: number) => from + (to - from) * share;

export const PARTS = [
  'body',
  'head',
  'tail',
  'mouth',
  'tongue',
  'belly',
  'leftEye',
  'rightEye',
  'leftPupil',
  'rightPupil',
  'leftLid',
  'rightLid',
  'leftArm',
  'rightArm',
  'leftFingers',
  'rightFingers',
] as const;
export type Part = (typeof PARTS)[number];
export type Frame = Record<Part, Record<string, string>>;

function eye(x: number, y: number, { shut, blink, pupil }: Pose) {
  const open = Math.round(Math.max(0.05, 1 - Math.max(shut * 1.25, blink)) * 100) / 100;
  return {
    ball: { transform: `translate(${f(x * 4, y * 4)}) scale(1 ${String(open)})` },
    pupil: {
      transform: `translate(${f(x * 11, y * 11)}) scale(${String(round(pupil * 10) / 10)})`,
    },
    lid: { opacity: String(shut > 0.75 ? 1 : 0) },
  };
}

function arm(side: -1 | 1, cheer: number) {
  const at = (x: number) => 190 + side * x;
  const [x, y] = [mix(108, 134, cheer), mix(357, 240, cheer)];
  // Two pairs of toes, as chameleons have: over the edge when holding, spread when cheering.
  const toe = (offset: number, up: number) => {
    const angle = (mix(90, up, cheer) * Math.PI) / 180;
    const from = x + offset * (1 - cheer);
    return `M${f(at(from), y)}L${f(at(from + Math.cos(angle) * 26), y + Math.sin(angle) * 26)}`;
  };
  return {
    arm: {
      d: `M${f(at(74), 326)}Q${f(at(mix(100, 134, cheer)), mix(318, 322, cheer))} ${f(at(x), y)}`,
    },
    fingers: { d: toe(-12, -118) + toe(12, -52) },
  };
}

export function frame(pose: Pose): Frame {
  const { smile, open, wide, gulp } = pose;
  const left = eye(pose.leftX, pose.leftY, pose);
  const right = eye(pose.rightX, pose.rightY, pose);
  const [leftArm, rightArm] = [arm(-1, pose.cheer), arm(1, pose.cheer)];
  const mouthY = MOUTH;
  const upper = f(190, mouthY + smile - open * 0.25);
  const lower = f(190, mouthY + smile + open * 1.35);
  const bulge = Math.sin(Math.PI * Math.min(1, Math.max(0, gulp)));
  return {
    body: {
      transform: `translate(${f(pose.x, pose.y)}) rotate(${f(pose.tilt, 190, 400)}) translate(190 400) scale(${String(1 + round(pose.squash * 50) / 100)} ${String(1 - round(pose.squash * 100) / 100)}) translate(-190 -400)`,
    },
    head: {
      transform: `translate(${f(pose.headX, pose.headY)}) rotate(${f(pose.headTilt, 190, 256)})`,
    },
    tail: { transform: `rotate(${f(pose.tail, 258, 372)})` },
    mouth: {
      d: `M${f(190 - wide, mouthY)}Q${upper} ${f(190 + wide, mouthY)}Q${lower} ${f(190 - wide, mouthY)}Z`,
    },
    tongue: { opacity: String(round(Math.min(1, Math.max(0, (open - 42) / 8)))) },
    belly: {
      transform: `translate(190 ${f(mix(290, 340, gulp))}) scale(${String(1 + Math.round(bulge * 16) / 100)} ${String(1 + Math.round(bulge * 7) / 100)}) translate(-190 ${f(-mix(290, 340, gulp))})`,
    },
    leftEye: left.ball,
    rightEye: right.ball,
    leftPupil: left.pupil,
    rightPupil: right.pupil,
    leftLid: left.lid,
    rightLid: right.lid,
    leftArm: leftArm.arm,
    rightArm: rightArm.arm,
    leftFingers: leftArm.fingers,
    rightFingers: rightArm.fingers,
  };
}

/** The middle of the open mouth, in the drawing's units, wherever the pose has moved it. */
export function mouthOf(pose: Pose): { x: number; y: number } {
  const turn = (x: number, y: number, degrees: number, aboutX: number, aboutY: number) => {
    const angle = (degrees * Math.PI) / 180;
    const [dx, dy] = [x - aboutX, y - aboutY];
    return [
      aboutX + dx * Math.cos(angle) - dy * Math.sin(angle),
      aboutY + dx * Math.sin(angle) + dy * Math.cos(angle),
    ] as const;
  };
  // The same steps as `head` and then `body` in `frame`, from the inside out.
  const [hx, hy] = turn(190, MOUTH + pose.smile / 2 + pose.open * 0.4, pose.headTilt, 190, 256);
  const x = 190 + (hx + pose.headX - 190) * (1 + pose.squash / 2);
  const y = 400 + (hy + pose.headY - 400) * (1 - pose.squash);
  const [bx, by] = turn(x, y, pose.tilt, 190, 400);
  return { x: bx + pose.x, y: by + pose.y };
}

/** The tail: one ribbon that leaves the body and winds two turns in on itself, with stripes. */
function tail(): { ribbon: string; stripes: string } {
  const centre = { x: 350, y: 262 };
  const points: [x: number, y: number, width: number][] = [];
  const curve = (t: number, a: number, b: number, c: number, d: number) =>
    (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
  for (let i = 0; i < 16; i++) {
    const t = i / 16;
    points.push([curve(t, 236, 282, 306, 350), curve(t, 388, 380, 326, 326), 40 - 4 * t]);
  }
  for (let i = 0; i <= 72; i++) {
    const t = i / 72;
    const angle = Math.PI / 2 - t * 2.15 * 2 * Math.PI;
    const radius = 64 - 56 * t ** 0.92;
    const y = centre.y + radius * Math.sin(angle);
    points.push([centre.x + radius * Math.cos(angle), y, 36 - 25 * t]);
  }
  const sides = points.map(([x, y, width], i) => {
    const [ax, ay] = points[Math.max(i - 1, 0)] ?? [x, y];
    const [bx, by] = points[Math.min(i + 1, points.length - 1)] ?? [x, y];
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const [nx, ny] = [((ay - by) / length) * (width / 2), ((bx - ax) / length) * (width / 2)];
    return { one: f(x + nx, y + ny), other: f(x - nx, y - ny) };
  });
  const strip = (from: number, to: number) => {
    const part = sides.slice(from, to + 1);
    const back = [...part].reverse();
    return `M${part.map(({ one }) => one).join('L')}L${back.map(({ other }) => other).join('L')}Z`;
  };
  let stripes = '';
  for (let i = 8; i < 78; i += 7) stripes += strip(i, i + 3);
  return { ribbon: strip(0, sides.length - 1), stripes };
}

export const TAIL = tail();

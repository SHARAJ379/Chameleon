import {
  ERROR,
  EYES,
  frame,
  IDLE,
  mouthOf,
  PARTS,
  SUCCESS,
  VIEW,
  type Frame,
  type Part,
  type Pose,
} from './pip-pose.ts';

export interface Point {
  x: number;
  y: number;
}

interface Shot {
  at: Point;
  file: HTMLElement;
  tongue: HTMLElement;
  strip: HTMLElement;
  tip: HTMLElement;
  /** Where the drawing is on the screen. */
  box: DOMRect;
  started: number;
}

/** Something to eat now and then, only for show. */
export interface Snack {
  /** What the eyes follow until the tongue comes. */
  readonly seen: HTMLElement;
  /** Gives the tongue what it brings back, which is drawn around its own top left corner. */
  readonly take: () => HTMLElement;
}

type Key = keyof Pose;
type Spring = readonly [stiffness: number, damping: number];

/** Everything moves on springs, so it can change its mind halfway without a jump. */
const BODY: Spring = [210, 21];
const FACE: Spring = [420, 32];
const SPRINGS: Partial<Record<Key, Spring>> = {
  // The two eyes never move alike: one is quick, the other follows in its own time.
  leftX: [520, 40],
  leftY: [520, 40],
  rightX: [130, 17],
  rightY: [130, 17],
  smile: FACE,
  open: [900, 46],
  wide: FACE,
  shut: FACE,
  pupil: FACE,
  blink: [2600, 90],
  headX: [280, 21],
  headY: [280, 21],
  headTilt: [280, 20],
  // The tail is last to arrive and swings a little past.
  tail: [90, 9],
  cheer: [230, 19],
  squash: [520, 24],
};
const KEYS = Object.keys(IDLE) as Key[];

/** Milliseconds from the drop. */
const WIND_UP = 110;
const SHOT = 125;
const HOLD = 55;
const PULL = 190;
const SWALLOW = 420;

/** When the cloud comes, at the earliest, and how long it drifts until the tongue gets it. */
const ARRIVAL = 900;
const DRIFT = 1900;

/** Between two snacks, at least and at most, and how long he looks at one first. */
const HUNGER = [8000, 10_000] as const;
const TEMPTED = 750;

/** How long the eyes stay on the last place that the pointer was, and on a tap. */
const POINTER = 2500;
const TAP = 1200;

const clamp = (value: number, limit = 1) => Math.max(-limit, Math.min(limit, value));
const px = (value: number) => `${value.toFixed(1)}px`;
const middleOf = (element: HTMLElement): Point => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => reducedMotion.matches;

/** Moves the parts of one drawn Pip. It only runs while something is moving. */
export class PipMotion {
  readonly #svg: SVGSVGElement;
  readonly #parts: [part: Part, element: Element][];
  readonly #now: Pose = { ...IDLE };
  readonly #speed: Pose = Object.fromEntries(KEYS.map((key) => [key, 0])) as unknown as Pose;
  #goal: Pose = { ...IDLE };
  #drawn: Partial<Frame> = {};
  #request = 0;
  #last = 0;
  #plan: { at: number; run: () => void }[] = [];
  #clock = 0;
  #catching = false;
  #seen = 0;
  #overlay: HTMLElement | null = null;
  #shot: Shot | null = null;
  #idle: ReturnType<typeof setTimeout> | undefined;
  #box: DOMRect | null = null;
  #measured = 0;
  readonly #sight: IntersectionObserver;
  #visible = true;
  /** Where the pointer went, until the next frame turns the eyes there. */
  #noticed: Point | null = null;
  #watchedUntil = 0;
  #watching: ReturnType<typeof setTimeout> | undefined;
  /** An upload that is still to come, or on its way, and what to do once it comes. */
  #cloud: HTMLElement | null = null;
  #came: () => void = () => undefined;
  #hungry: ReturnType<typeof setTimeout> | undefined;
  #snack: Snack | null = null;
  /** What the tongue is getting right now is only for show, so a file may interrupt that. */
  #forShow = false;

  constructor(svg: SVGSVGElement) {
    this.#svg = svg;
    this.#parts = PARTS.flatMap((part) =>
      [...svg.querySelectorAll(`[data-part="${part}"]`)].map((element): [Part, Element] => [
        part,
        element,
      ]),
    );
    this.#sight = new IntersectionObserver(([entry]) => {
      const wasVisible = this.#visible;
      this.#visible = entry?.isIntersecting ?? false;
      if (this.#visible) {
        // Back in view. The first report, right after Pip appears, leaves nothing to draw.
        if (!wasVisible) this.#start();
      } else if (!this.#occupied()) {
        // Out of view, so a glance that was under way is over.
        this.#plan = [];
        this.#aim(IDLE);
      }
    });
    this.#sight.observe(svg);
    addEventListener('pointermove', this.#pointed, { passive: true });
    addEventListener('pointerup', this.#tapped, { passive: true });
    this.#rest();
  }

  /** On computers the eyes stay with the pointer. A finger that moves is scrolling. */
  readonly #pointed = ({ pointerType, clientX, clientY }: PointerEvent): void => {
    if (pointerType !== 'touch') this.#notice({ x: clientX, y: clientY }, POINTER);
  };

  /** On phones they glance at a tap. One that turns into scrolling never gets here. */
  readonly #tapped = ({ pointerType, clientX, clientY }: PointerEvent): void => {
    if (pointerType === 'touch') this.#notice({ x: clientX, y: clientY }, TAP);
  };

  /** Pointers move many times in a frame, so this only takes note. The next frame does the rest. */
  #notice(at: Point, duration: number): void {
    if (!this.#visible || document.hidden || still() || this.#occupied()) return;
    this.#noticed = at;
    this.#watchedUntil = performance.now() + duration;
    this.#watching ??= setTimeout(this.#lookAway, duration);
    this.#start();
  }

  /** One timer for the whole time, instead of a new one for every movement. */
  readonly #lookAway = (): void => {
    const left = this.#watchedUntil - performance.now();
    this.#watching = left > 1 ? setTimeout(this.#lookAway, left) : undefined;
    if (this.#watching === undefined && !this.#occupied()) this.#aim(IDLE);
  };

  /** Files, and how a conversion went, matter more than the pointer. */
  #occupied(): boolean {
    const { busy, mood } = this.#svg.dataset;
    return busy !== undefined || mood !== undefined;
  }

  /** Every few seconds a glance or a blink, and nothing at all to draw in between. */
  #rest(wait = 2200 + Math.random() * 2600): void {
    this.#idle = setTimeout(() => {
      this.#rest();
      if (this.#occupied() || still() || this.#hidden()) return;
      if (this.#cloud !== null) {
        this.#drift(this.#cloud);
        return;
      }
      if (this.#watching !== undefined) return;
      const blink = [
        {
          at: 0,
          run: () => {
            this.#aim({ ...this.#goal, blink: 1 });
          },
        },
        {
          at: 110,
          run: () => {
            this.#aim({ ...this.#goal, blink: 0 });
          },
        },
      ];
      // Each eye picks a place of its own, or one of them stays where it is.
      const any = () => Math.random() * 1.8 - 0.9;
      const glance = { ...IDLE, leftX: any(), leftY: any() * 0.6 };
      if (Math.random() < 0.7) Object.assign(glance, { rightX: any(), rightY: any() * 0.6 });
      const back = {
        at: 1500,
        run: () => {
          this.#aim(IDLE);
        },
      };
      if (Math.random() < 0.4) this.#schedule(blink);
      else {
        this.#aim(glance);
        this.#schedule([back]);
      }
    }, wait);
  }

  /**
   * An upload, as a small cloud that drifts in. It is hidden until Pip has nothing else to do. The
   * eyes go with it, and then the tongue gets it. Files matter more, and chase it away.
   */
  invite(cloud: HTMLElement, came: () => void): void {
    this.#cloud = cloud;
    this.#came = came;
    clearTimeout(this.#idle);
    this.#rest(ARRIVAL);
  }

  #drift(cloud: HTMLElement): void {
    this.#svg.dataset['busy'] = '';
    cloud.dataset['state'] = 'drifting';
    this.#came();
    const snap = () => {
      this.#box = null;
      const [at, box] = [middleOf(cloud), this.#where()];
      // It stays right there from now on, but for what the tongue does to it.
      cloud.dataset['state'] = 'caught';
      if (this.#hidden()) {
        this.#stopCatching();
        this.#aim(IDLE);
        return;
      }
      // Beside the drawing, where both move with the page. The place counts from its corner.
      const overlay = document.createElement('div');
      overlay.className = 'pip-overlay';
      cloud.before(overlay);
      this.#overlay = overlay;
      this.#forShow = true;
      this.#fetch(at, cloud, { x: box.left, y: box.top }, () => {
        cloud.dataset['state'] = 'gone';
        this.#cloud = null;
      });
    };
    this.#schedule([{ at: DRIFT, run: snap }]);
  }

  /** Every 8 to 10 seconds he may have one of these. The cloud comes first, and files always do. */
  feed(offer: (mouth: Point) => Snack | null): void {
    const [least, most] = HUNGER;
    this.#hungry = setTimeout(
      () => {
        this.feed(offer);
        if (this.#cloud !== null || this.#occupied() || still() || this.#hidden()) return;
        const { left, top } = this.#where();
        const [mouth, scale] = [mouthOf(IDLE), this.#scale()];
        const snack = offer({
          x: left + (mouth.x - VIEW.x) * scale,
          y: top + (mouth.y - VIEW.y) * scale,
        });
        if (snack !== null) this.#snap(snack);
      },
      least + Math.random() * (most - least),
    );
  }

  #snap(snack: Snack): void {
    this.#svg.dataset['busy'] = '';
    this.#snack = snack;
    const snap = () => {
      this.#snack = null;
      this.#box = null;
      if (this.#hidden()) {
        this.#stopCatching();
        this.#aim(IDLE);
        return;
      }
      const [at, box] = [middleOf(snack.seen), this.#where()];
      const thing = snack.take();
      thing.style.left = px(at.x - box.left);
      thing.style.top = px(at.y - box.top);
      const overlay = document.createElement('div');
      overlay.className = 'pip-overlay';
      overlay.setAttribute('aria-hidden', 'true');
      overlay.append(thing);
      this.#svg.after(overlay);
      this.#overlay = overlay;
      this.#forShow = true;
      this.#fetch(at, thing, { x: box.left, y: box.top }, () => undefined);
    };
    this.#schedule([{ at: TEMPTED, run: snap }]);
  }

  #hidden(): boolean {
    const box = this.#where();
    return document.hidden || box.bottom < 0 || box.top > innerHeight || box.width === 0;
  }

  /** Both eyes follow this place on the screen, each from where it is. Null goes back to rest. */
  look(at: Point | null): void {
    if (this.#catching) {
      if (at === null || !this.#forShow) return;
      this.#stopCatching();
    }
    if (at === null) {
      this.#seen = 0;
      delete this.#svg.dataset['busy'];
      this.#aim(IDLE);
      return;
    }
    if (this.#seen === 0) this.#seen = performance.now();
    this.#shoo();
    this.#snack = null;
    this.#plan = [];
    delete this.#svg.dataset['mood'];
    this.#svg.dataset['busy'] = '';
    const gaze = this.#gaze(at);
    // The slower eye is still looking somewhere else when the first one has found the file.
    const searching = performance.now() - this.#seen < 260;
    this.#aim({
      ...IDLE,
      ...gaze,
      ...(searching ? { rightX: 0.75, rightY: -0.6 } : {}),
      ...this.#lean(at, 1),
      pupil: 1.12,
      smile: 22,
    });
  }

  /**
   * The tongue goes to `at`, sticks to the file there, and brings it back. `swallowed` runs when the
   * file is in, which is when the color changes. Nothing waits for any of this.
   */
  catch(at: Point, swallowed: () => void): void {
    this.#stopCatching();
    this.#box = null;
    if (still() || this.#hidden()) {
      this.#aim(IDLE);
      swallowed();
      return;
    }
    this.#svg.dataset['busy'] = '';
    this.#fetch(at, this.#file(at), { x: 0, y: 0 }, swallowed);
  }

  /** The overlay with the tongue is there already, and `corner` is where it is on the screen. */
  #fetch(at: Point, thing: HTMLElement, corner: Point, swallowed: () => void): void {
    this.#catching = true;
    const gaze = this.#gaze(at);
    const lean = this.#lean(at, 1);

    // Down and away first, like a spring being pressed.
    this.#aim({
      ...IDLE,
      ...gaze,
      x: -lean.x * 0.7,
      tilt: -lean.tilt * 0.6,
      headY: 14,
      squash: 0.09,
      pupil: 1.25,
      smile: 6,
      wide: 26,
      open: 8,
      tail: -10,
    });
    this.#schedule([
      {
        at: WIND_UP,
        run: () => {
          this.#aim({
            ...IDLE,
            ...gaze,
            ...this.#lean(at, 1.5),
            squash: -0.05,
            pupil: 0.85,
            smile: 2,
            wide: 27,
            open: 40,
            tail: 14,
          });
          this.#shoot(at, thing, corner);
        },
      },
      {
        at: WIND_UP + SHOT + HOLD + PULL,
        run: () => {
          this.#overlay?.remove();
          this.#overlay = null;
          this.#shot = null;
          swallowed();
          this.#now.gulp = 0;
          this.#aim({ ...IDLE, headY: 12, squash: 0.08, smile: 12, wide: 34, shut: 1, gulp: 1 });
        },
      },
      {
        at: WIND_UP + SHOT + HOLD + PULL + SWALLOW,
        run: () => {
          this.#catching = false;
          this.#forShow = false;
          delete this.#svg.dataset['busy'];
          this.#now.gulp = 0;
          this.#speed.gulp = 0;
          this.#aim(IDLE);
        },
      },
    ]);
  }

  react(how: 'success' | 'error'): void {
    this.#svg.dataset['mood'] = how;
    const pose = { ...IDLE, ...(how === 'success' ? SUCCESS : ERROR) };
    this.#aim(pose);
    const beats: { at: number; run: () => void }[] =
      how === 'success'
        ? [260, 520, 780].map((at, index) => ({
            at,
            // Two small bounces.
            run: () => {
              this.#aim(
                index === 1 ? { ...pose, y: -12, tail: 4 } : { ...pose, y: -2, squash: 0.05 },
              );
            },
          }))
        : [240, 420, 600].map((at, index) => ({
            at,
            // A short shake of the head.
            run: () => {
              this.#aim({ ...pose, headX: [8, -10, -4][index] ?? 0 });
            },
          }));
    this.#schedule([
      ...(still() ? [] : beats),
      {
        at: how === 'success' ? 1700 : 2400,
        run: () => {
          delete this.#svg.dataset['mood'];
          this.#aim(IDLE);
        },
      },
    ]);
  }

  destroy(): void {
    clearTimeout(this.#idle);
    clearTimeout(this.#hungry);
    clearTimeout(this.#watching);
    this.#sight.disconnect();
    removeEventListener('pointermove', this.#pointed);
    removeEventListener('pointerup', this.#tapped);
    cancelAnimationFrame(this.#request);
    this.#request = 0;
    this.#stopCatching();
  }

  /** The cloud is gone, whether it was there already or not. */
  #shoo(): void {
    if (this.#cloud !== null) this.#cloud.dataset['state'] = 'gone';
    this.#cloud = null;
  }

  #stopCatching(): void {
    this.#shoo();
    this.#snack = null;
    this.#forShow = false;
    this.#plan = [];
    this.#overlay?.remove();
    this.#overlay = null;
    this.#shot = null;
    this.#catching = false;
    this.#seen = 0;
    delete this.#svg.dataset['mood'];
    delete this.#svg.dataset['busy'];
  }

  /** Where the drawing is. Measuring makes the browser lay out the page, so it's done rarely. */
  #where(): DOMRect {
    const now = performance.now();
    if (this.#box === null || now - this.#measured > 400) {
      this.#box = this.#svg.getBoundingClientRect();
      this.#measured = now;
    }
    return this.#box;
  }

  #scale(): number {
    return this.#where().width / VIEW.width;
  }

  #gaze(at: Point) {
    const box = this.#where();
    const scale = this.#scale();
    const from = ({ x, y }: Point) => {
      const dx = at.x - (box.left + (x - VIEW.x) * scale);
      const dy = at.y - (box.top + (y - VIEW.y) * scale);
      const far = Math.max(Math.hypot(dx, dy), box.width * 0.45);
      return { x: dx / far, y: dy / far };
    };
    const [left, right] = [from(EYES.left), from(EYES.right)];
    return { leftX: left.x, leftY: left.y, rightX: right.x, rightY: right.y };
  }

  #lean(at: Point, much: number) {
    const box = this.#where();
    const dx = clamp((at.x - (box.left + box.width * 0.43)) / 420);
    const dy = clamp((at.y - (box.top + box.height * 0.6)) / 320);
    return {
      x: dx * 13 * much,
      y: Math.max(-6, dy * 5) * much,
      tilt: dx * 7 * much,
      headX: dx * 9 * much,
      headY: dy * 9 * much,
      headTilt: dx * 7 * much,
      tail: -dx * 9 * much,
    };
  }

  /** A stand-in for the file, exactly where the real one was let go. */
  #file(at: Point): HTMLElement {
    const overlay = document.createElement('div');
    overlay.className = 'pip-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    const file = document.createElement('div');
    file.className = 'pip-file';
    file.style.left = `${String(at.x)}px`;
    file.style.top = `${String(at.y)}px`;
    overlay.append(file);
    document.body.append(overlay);
    this.#overlay = overlay;
    file.animate(
      [
        { transform: 'scale(0.4)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: WIND_UP, easing: 'cubic-bezier(0.3, 1.5, 0.6, 1)' },
    );
    return file;
  }

  #shoot(at: Point, file: HTMLElement, corner: Point): void {
    if (this.#overlay === null) return;
    const tongue = document.createElement('div');
    tongue.className = 'pip-tongue';
    tongue.style.setProperty('--thick', `${String(Math.max(8, 19 * this.#scale()))}px`);
    const strip = document.createElement('div');
    const tip = document.createElement('span');
    tongue.append(strip, tip);
    this.#overlay.prepend(tongue);
    const { left, top, width, height } = this.#where();
    this.#shot = {
      at: { x: at.x - corner.x, y: at.y - corner.y },
      file,
      tongue,
      strip,
      tip,
      box: new DOMRect(left - corner.x, top - corner.y, width, height),
      started: performance.now(),
    };
  }

  /**
   * One frame of the tongue. It starts at the mouth, which moves, and ends at the file, which doesn't
   * until it is hit. Only transforms change, so nothing has to be laid out again.
   */
  #drawShot(): void {
    if (this.#shot === null) return;
    const { at, file, tongue, strip, tip, box, started } = this.#shot;
    const scale = box.width / VIEW.width;
    const mouth = mouthOf(this.#now);
    const [x, y] = [box.left + (mouth.x - VIEW.x) * scale, box.top + (mouth.y - VIEW.y) * scale];
    const [dx, dy] = [at.x - x, at.y - y];
    const length = Math.hypot(dx, dy) || 1;

    const time = performance.now() - started;
    const out = Math.min(1, time / SHOT);
    const hit = Math.min(1, Math.max(0, time - SHOT) / HOLD);
    const back = Math.min(1, Math.max(0, time - SHOT - HOLD) / PULL);
    // Out: fast from the start. Back: slow to give, then all at once.
    const reach = back > 0 ? 1 - back ** 2.4 : 1 - (1 - out) ** 2.6;
    // Stretched thin on the way out, thick again on the way back.
    const thin = back > 0 ? 1.1 + back * 0.2 : hit > 0 ? 0.75 + hit * 0.35 : 1.1 - out * 0.35;
    const bump = Math.sin(Math.PI * hit);

    tongue.style.transform = `translate(${px(x)}, ${px(y)}) rotate(${String(Math.atan2(dy, dx))}rad)`;
    strip.style.transform = `scale(${String((length * reach) / 100)}, ${String(thin)})`;
    tip.style.transform = `translateX(${px(length * reach)}) scale(${String(1 - bump * 0.15)}, ${String(1 + bump * 0.3)})`;
    if (time < SHOT) return;
    const away = (reach - 1) * length + bump * 9;
    const size = 1 - back ** 3 * (1 - Math.min(0.42, 0.75 * scale));
    const turn = clamp(dx / 200) * -26 * back;
    file.style.transform = `translate(${px((dx / length) * away)}, ${px((dy / length) * away)}) rotate(${String(turn)}deg) scale(${String(size * (1 + bump * 0.16))}, ${String(size * (1 - bump * 0.16))})`;
  }

  #schedule(plan: { at: number; run: () => void }[]): void {
    this.#plan = plan;
    this.#clock = performance.now();
    this.#start();
  }

  #aim(goal: Pose): void {
    this.#goal = goal;
    if (still()) {
      Object.assign(this.#now, goal);
      for (const key of KEYS) this.#speed[key] = 0;
    }
    this.#start();
  }

  #start(): void {
    if (this.#request !== 0) return;
    this.#last = performance.now();
    this.#request = requestAnimationFrame(this.#tick);
  }

  readonly #tick = (): void => {
    const time = performance.now();
    // After a long pause, carry on from here rather than leaping ahead.
    let left = Math.min(time - this.#last, 100) / 1000;
    this.#last = time;
    while (this.#plan[0] !== undefined && time - this.#clock >= this.#plan[0].at) {
      this.#plan.shift()?.run();
    }
    if (this.#noticed !== null && !this.#occupied()) {
      // Only the eyes. Each has its own spring, so one gets there first and the other trails behind.
      this.#plan = [];
      this.#goal = { ...IDLE, ...this.#gaze(this.#noticed) };
    }
    this.#noticed = null;
    const lure = this.#cloud?.dataset['state'] === 'drifting' ? this.#cloud : this.#snack?.seen;
    if (lure !== undefined) {
      const at = middleOf(lure);
      this.#goal = {
        ...IDLE,
        ...this.#gaze(at),
        ...this.#lean(at, 0.5),
        pupil: 1.12,
        smile: 22,
      };
    }
    let moving = this.#plan.length > 0;
    if (!this.#visible && !this.#catching) {
      // Nobody sees it, so it is where it was going. It is drawn there when it is back in view.
      Object.assign(this.#now, this.#goal);
      for (const key of KEYS) this.#speed[key] = 0;
      this.#request = moving ? requestAnimationFrame(this.#tick) : 0;
      return;
    }
    // In small steps, so that a slow device sees the same movement in fewer frames.
    for (; left > 0; left -= 0.008) {
      const step = Math.min(left, 0.008);
      for (const key of KEYS) {
        const [stiffness, damping] = SPRINGS[key] ?? BODY;
        const push = (this.#goal[key] - this.#now[key]) * stiffness - this.#speed[key] * damping;
        this.#speed[key] += push * step;
        this.#now[key] += this.#speed[key] * step;
      }
    }
    for (const key of KEYS) {
      if (Math.abs(this.#speed[key]) > 0.01 || Math.abs(this.#goal[key] - this.#now[key]) > 0.005) {
        moving = true;
      }
    }
    if (!moving) Object.assign(this.#now, this.#goal);
    this.#draw();
    this.#request = moving ? requestAnimationFrame(this.#tick) : 0;
  };

  #draw(): void {
    const next = frame(this.#now);
    for (const [part, element] of this.#parts) {
      for (const [name, value] of Object.entries(next[part])) {
        if (this.#drawn[part]?.[name] !== value) element.setAttribute(name, value);
      }
    }
    this.#drawn = next;
    this.#drawShot();
  }
}

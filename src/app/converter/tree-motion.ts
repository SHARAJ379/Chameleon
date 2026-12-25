import type { Skin } from '@/ui/appearance.ts';

interface Card {
  /** Fixed to the wood at its top. CSS makes it sway. */
  readonly hanging: HTMLElement;
  /** Turns around the same place, by what the pointer does. */
  readonly swing: HTMLElement;
  readonly file: HTMLElement;
  /** The color it came with. */
  readonly own: string | undefined;
  /** In degrees, and in degrees per second. */
  turn: number;
  speed: number;
}

/** A push is over in about two seconds, and never takes a card far enough to touch a word. */
const STIFFNESS = 42;
const DAMPING = 2.6;
const FURTHEST = 6;

/** Milliseconds: how a new color goes from card to card. */
const STEP = 85;
const WORN = 460;

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => reducedMotion.matches;
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/** Moves the files on the branch. It only runs while one moves. */
export class TreeMotion {
  readonly #tree: HTMLElement;
  readonly #cards: Card[];
  #quiet = false;
  #visible = true;
  readonly #sight: IntersectionObserver;
  #request = 0;
  #last = 0;
  #pointer: { x: number; y: number; at: number } | null = null;
  /** How far the pointer went to the right since the last frame. */
  #wind = 0;
  #places = new Map<Card, DOMRect>();
  #measured = 0;
  readonly #timers = new Set<ReturnType<typeof setTimeout>>();
  readonly #wave = new Set<ReturnType<typeof setTimeout>>();

  constructor(tree: HTMLElement) {
    this.#tree = tree;
    this.#cards = [...tree.querySelectorAll<HTMLElement>('.hanging')].flatMap((hanging) => {
      const swing = hanging.querySelector<HTMLElement>('.swing');
      const file = hanging.querySelector<HTMLElement>('.file');
      if (swing === null || file === null) return [];
      return [{ hanging, swing, file, own: file.dataset['skin'], turn: 0, speed: 0 }];
    });
    this.#sight = new IntersectionObserver(([entry]) => {
      this.#visible = entry?.isIntersecting ?? false;
      this.#update();
    });
    this.#sight.observe(tree);
    document.addEventListener('visibilitychange', this.#update);
    addEventListener('pointermove', this.#pointed, { passive: true });
    // It has grown by then.
    this.#later(1200, () => {
      delete tree.dataset['grow'];
    });
  }

  /** A file is on its way, or in the list. It matters more than anything here. */
  hush(quiet: boolean): void {
    this.#quiet = quiet;
    this.#update();
  }

  /** The color of a newly chosen format goes through the cards, from Pip's side to the end. */
  wear(skin: Skin): void {
    for (const timer of this.#wave) clearTimeout(timer);
    this.#wave.clear();
    const cards = this.#cards.filter(({ own }) => own !== 'paper');
    if (still() || this.#resting()) {
      for (const card of cards) this.#dress(card);
      return;
    }
    cards.reverse().forEach((card, index) => {
      const put = () => {
        card.file.dataset['skin'] = skin;
        this.#push(card, 26);
      };
      this.#later(index * STEP, put, this.#wave);
      this.#later(
        index * STEP + WORN,
        () => {
          this.#dress(card);
        },
        this.#wave,
      );
    });
  }

  destroy(): void {
    this.#sight.disconnect();
    document.removeEventListener('visibilitychange', this.#update);
    removeEventListener('pointermove', this.#pointed);
    cancelAnimationFrame(this.#request);
    this.#request = 0;
    for (const timer of [...this.#timers, ...this.#wave]) clearTimeout(timer);
  }

  #resting(): boolean {
    return this.#quiet || !this.#visible || document.hidden;
  }

  readonly #update = (): void => {
    const resting = this.#resting();
    this.#tree.toggleAttribute('data-still', resting);
    if (!resting) return;
    // Nothing left to work out, either.
    cancelAnimationFrame(this.#request);
    this.#request = 0;
    this.#wind = 0;
    for (const card of this.#cards) {
      card.turn = 0;
      card.speed = 0;
      card.swing.style.rotate = '';
    }
  };

  #later(wait: number, run: () => void, among = this.#timers): void {
    const timer = setTimeout(() => {
      among.delete(timer);
      run();
    }, wait);
    among.add(timer);
  }

  /** Back to its own color. */
  #dress(card: Card): void {
    card.file.dataset['skin'] = card.own;
  }

  /** A finger that moves is scrolling. */
  readonly #pointed = ({ pointerType, clientX, clientY, timeStamp }: PointerEvent): void => {
    if (pointerType === 'touch' || still() || this.#resting()) return;
    const before = this.#pointer;
    this.#pointer = { x: clientX, y: clientY, at: timeStamp };
    if (before === null || timeStamp - before.at > 250) return;
    this.#wind += clientX - before.x;
    this.#start();
  };

  /** The pointer moves the air around it, and the cards that are near go with that. */
  #blow(): void {
    const wind = clamp(this.#wind, 45);
    this.#wind = 0;
    if (this.#pointer === null || wind === 0) return;
    const now = performance.now();
    if (now - this.#measured > 600) {
      this.#measured = now;
      this.#places = new Map(this.#cards.map((card) => [card, card.file.getBoundingClientRect()]));
    }
    for (const [card, { left, top, width, height }] of this.#places) {
      if (width === 0) continue;
      const away = Math.hypot(
        this.#pointer.x - left - width / 2,
        this.#pointer.y - top - height / 2,
      );
      const near = 1 - away / (width * 1.7);
      if (near > 0) this.#push(card, -wind * near * 0.9);
    }
  }

  #push(card: Card, speed: number): void {
    if (this.#resting()) return;
    const most = Math.sqrt(STIFFNESS * Math.max(0, FURTHEST ** 2 - card.turn ** 2));
    card.speed = clamp(card.speed + speed, most);
    this.#start();
  }

  #start(): void {
    if (this.#request !== 0 || still()) return;
    this.#last = performance.now();
    this.#request = requestAnimationFrame(this.#tick);
  }

  readonly #tick = (): void => {
    const time = performance.now();
    let left = Math.min(time - this.#last, 100) / 1000;
    this.#last = time;
    this.#blow();
    // In small steps, so that a slow device sees the same movement in fewer frames.
    for (; left > 0; left -= 0.008) {
      const step = Math.min(left, 0.008);
      for (const card of this.#cards) {
        card.speed -= (card.turn * STIFFNESS + card.speed * DAMPING) * step;
        card.turn += card.speed * step;
      }
    }
    let moving = false;
    for (const card of this.#cards) {
      if (card.turn === 0 && card.speed === 0) continue;
      if (Math.abs(card.turn) < 0.03 && Math.abs(card.speed) < 0.3) {
        card.turn = 0;
        card.speed = 0;
      } else moving = true;
      card.swing.style.rotate = `${card.turn.toFixed(2)}deg`;
    }
    this.#request = moving ? requestAnimationFrame(this.#tick) : 0;
  };
}

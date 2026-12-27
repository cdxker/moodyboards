// Scrolling in the large view: one flick of a trackpad, or one notch of a wheel, is one item.
// A trackpad goes on sending its momentum for a second after the fingers lift, so after a step the rest of that flick
// is let go, until the wheel falls quiet or a new push arrives.

/** After a step, or after scrolling inside something, how long before a new push can count. */
const COOLDOWN = 400;
/** The wheel has stopped after this long without an event. */
const QUIET = 160;
/** How far to scroll for a step, so resting fingers don't move the page. */
const PUSH = 20;

export interface WheelTick {
  /** pixels down */
  dy: number;
  /** milliseconds */
  at: number;
  /** something under the pointer can still scroll this way, and takes it */
  inside: boolean;
}

/** Feed it every wheel event: it answers 1 for the next item, -1 for the previous, 0 to stay. */
export function wheelSteps() {
  let sum = 0, last = -Infinity, size = 0;
  let locked = false, since = 0, floor = 0;
  const lock = (at: number, d: number) => { locked = true; since = at; floor = d; sum = 0; };
  return ({ dy, at, inside }: WheelTick): -1 | 0 | 1 => {
    if (!dy) return 0;
    const d = Math.abs(dy), quiet = at - last > QUIET, notch = d >= 50 && d === size;
    if (at - last > COOLDOWN || Math.sign(dy) !== Math.sign(sum)) sum = 0;
    last = at;
    size = d;
    if (inside) { lock(at, d); return 0; }
    if (locked && !quiet) {
      if (at - since < COOLDOWN) { floor = d; return 0; }
      // Momentum only fades. A wheel that keeps turning repeats the same size, and a new push is clearly bigger.
      if (!notch && d <= floor * 2 + 10) { floor = Math.min(floor, d); return 0; }
    }
    locked = false;
    sum += dy;
    if (Math.abs(sum) < PUSH) return 0;
    const step = sum > 0 ? 1 : -1;
    lock(at, d);
    return step;
  };
}

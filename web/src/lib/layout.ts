// Gallery geometry. Pure functions: items + width in, a box per tile and per section header out.
// Every tile's size is known before its picture loads (measured w/h, or a stand-in by kind), so a tile
// never moves once placed, and appending a page only adds boxes below.
import type { Board, Item, Size, View } from "./types";

export const GAP = 20;
/** Phones show two columns, so the gutter halves. */
export const GAP_NARROW = 10;
/** The caption line under every picture. A tile's box includes it. */
export const CAP_H = 28;
export const SIZES: Record<Size, number> = { tiny: 150, small: 210, medium: 300, large: 460 };
/** Section headers have a fixed height so the layout never has to measure the DOM. */
export const HEAD_H = 56;
export const HEAD_H_FIRST = 40;

export interface Box { x: number; y: number; w: number; h: number }
/** "stack" is a storyboard drawn as one tile: it takes the place and shape of its first panel. */
export type Entry = { type: "item"; key: string; item: Item } | { type: "head"; key: string; section: string; count: number }
  | { type: "stack"; key: string; item: Item; board: Board; panels: Item[] };

/** Height / width of a tile. Learned ratios (pictures not measured by the server yet) come from `natural`. */
export function ratio(it: Item, natural: Map<string, number>) {
  if (it.kind === "poem") return 1.25;
  if (it.kind === "email") return 0.8;
  if (it.kind === "audio" && !it.thumb_url) return 0.75;
  if (it.w && it.h && it.w > 0 && it.h > 0) return it.h / it.w;
  if (it.kind === "song") return 1; // Suno cover art is square
  if (it.kind === "video") return 9 / 16;
  return natural.get(it.id) || 1;
}

export interface LayoutResult { boxes: Map<string, Box>; height: number }

export function layout(entries: Entry[], W: number, view: View, size: Size, natural: Map<string, number>, narrow: boolean): LayoutResult {
  const boxes = new Map<string, Box>();
  if (!entries.length || W <= 0) return { boxes, height: 0 };
  const cell = SIZES[size] || SIZES.medium;
  const gap = narrow ? GAP_NARROW : GAP;
  const headH = (top: number) => (top === 0 ? HEAD_H_FIRST : HEAD_H);

  const trailingGap = entries.at(-1)?.type === "head" ? 0 : gap;

  if (view === "full") {
    // Even rows: fill a row at the target height until it is full, then scale it to the exact width.
    // A section's last row keeps the target height and sits left, so nothing gets blown up.
    const h0 = narrow ? 130 : Math.round(cell * 0.75);
    let top = 0, sum = 0;
    let row: { key: string; a: number }[] = [];
    const flush = (last: boolean) => {
      if (!row.length) return;
      const h = last ? h0 : Math.min(h0 * 1.6, (W - gap * (row.length - 1)) / sum);
      let x = 0;
      row.forEach((r, i) => {
        const x0 = Math.round(x), x1 = !last && i === row.length - 1 ? W : Math.round(x + r.a * h);
        boxes.set(r.key, { x: x0, y: top, w: x1 - x0, h: Math.round(h) + CAP_H });
        x += r.a * h + gap;
      });
      top += Math.round(h) + CAP_H + gap;
      row = [];
      sum = 0;
    };
    for (const e of entries) {
      if (e.type === "head") {
        flush(true);
        const hh = headH(top);
        boxes.set(e.key, { x: 0, y: top, w: W, h: hh });
        top += hh;
        continue;
      }
      const a = Math.min(3, Math.max(0.4, 1 / ratio(e.item, natural)));
      row.push({ key: e.key, a });
      sum += a;
      if (sum * h0 + gap * (row.length - 1) >= W) flush(false);
    }
    flush(true);
    return { boxes, height: Math.max(0, top - trailingGap) };
  }

  // Staggered (masonry) and Square: columns of about `cell` width; each tile goes to the shortest column,
  // which keeps reading order left to right. Square is the same with every ratio set to 1.
  const cols = narrow ? 2 : Math.max(1, Math.floor((W + gap) / (cell + gap)));
  const cw = (W - gap * (cols - 1)) / cols;
  const heights = new Array<number>(cols).fill(0);
  for (const e of entries) {
    if (e.type === "head") {
      const top = Math.max(...heights), hh = headH(top);
      boxes.set(e.key, { x: 0, y: top, w: W, h: hh });
      heights.fill(top + hh);
      continue;
    }
    let c = 0;
    for (let i = 1; i < cols; i++) if (heights[i] < heights[c] - 0.5) c = i;
    const h = Math.round(cw * (view === "square" ? 1 : ratio(e.item, natural))) + CAP_H;
    boxes.set(e.key, { x: Math.round(c * (cw + gap)), y: heights[c], w: cw, h });
    heights[c] += h + gap;
  }
  return { boxes, height: Math.max(...heights) };
}

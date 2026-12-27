import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hint } from "@/lib/shortcuts";

type Point = { x: number; y: number };
const fit = { x: 0, y: 0, scale: 1 };
const maxScale = 8;
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

function gesture(points: Map<number, Point>) {
  const [a, b = a] = points.values();
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) };
}

export function ZoomImage({ src, alt }: { src: string; alt: string }) {
  const viewport = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const tap = useRef<Point | null>(null);
  const [view, setView] = useState(fit);
  const zoomed = useRef(false);
  useEffect(() => { zoomed.current = view.scale > 1; }, [view.scale]);

  // Keep the same image point under the midpoint of a pinch.
  // A wheel or button zoom has a stationary anchor, a drag has factor 1.
  const move = useCallback((factor: number, from?: Point, to = from) => {
    const frame = viewport.current!.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = image.current!;
    const cx = frame.left + frame.width / 2, cy = frame.top + frame.height / 2;
    const start = from ?? { x: cx, y: cy };
    const end = to ?? start;
    setView(old => {
      const scale = Math.max(1, Math.min(maxScale, old.scale * factor));
      if (scale === 1) return fit;
      const ratio = scale / old.scale;
      const x = end.x - cx + (old.x + cx - start.x) * ratio;
      const y = end.y - cy + (old.y + cy - start.y) * ratio;
      return {
        scale,
        x: clamp(x, Math.max(0, (width * scale - frame.width) / 2)),
        y: clamp(y, Math.max(0, (height * scale - frame.height) / 2)),
      };
    });
  }, []);

  useEffect(() => {
    const frame = viewport.current!;
    // Ctrl or Cmd zooms, and a trackpad pinch arrives as Ctrl. A plain scroll moves around a zoomed picture; over a
    // whole one it is left to the viewer, which steps to the next item.
    function wheel(e: WheelEvent) {
      const zoom = e.ctrlKey || e.metaKey;
      if (!zoom && !zoomed.current) return;
      e.preventDefault();
      e.stopPropagation();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? frame.clientHeight : 1;
      const at = { x: e.clientX, y: e.clientY };
      if (zoom) move(Math.exp(clamp(-e.deltaY * unit * 0.01, 0.25)), at); // a mouse notch is far bigger than a pinch
      else move(1, at, { x: at.x - e.deltaX * unit, y: at.y - e.deltaY * unit });
    }
    frame.addEventListener("wheel", wheel, { passive: false });
    const observer = new ResizeObserver(() => move(1));
    observer.observe(frame);
    observer.observe(image.current!);
    return () => {
      frame.removeEventListener("wheel", wheel);
      observer.disconnect();
    };
  }, [move]);

  return (
    <div className="absolute inset-0 flex flex-col">
      <div ref={viewport}
        className="flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden p-4 select-none md:p-8"
        onPointerDown={e => {
          const points = pointers.current;
          if (e.button !== 0 || points.size >= 2) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const point = { x: e.clientX, y: e.clientY };
          points.set(e.pointerId, point);
          tap.current = points.size === 1 && e.target === image.current ? point : null;
        }}
        onPointerMove={e => {
          const points = pointers.current;
          if (!points.has(e.pointerId)) return;
          const start = tap.current;
          if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return;
          tap.current = null;
          const before = gesture(points);
          points.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const after = gesture(points);
          move(before.span ? after.span / before.span : 1, before, after);
        }}
        onPointerUp={e => {
          if (!pointers.current.delete(e.pointerId)) return;
          if (tap.current) {
            if (view.scale > 1) setView(fit);
            else move(2, tap.current);
          }
          tap.current = null;
        }}
        onLostPointerCapture={e => {
          pointers.current.delete(e.pointerId);
          tap.current = null;
        }}
      >
        <img ref={image} src={src} alt={alt} draggable={false}
          className="max-h-full max-w-full shrink-0"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            cursor: view.scale === 1 ? "zoom-in" : "grab" }} />
      </div>
      <div role="group" aria-label="Image zoom" className="flex shrink-0 items-center justify-center gap-1 pb-4">
        <Button variant="ghost" size="icon" aria-label="Zoom out" {...hint("Zoom out", undefined, "top")} disabled={view.scale === 1} onClick={() => move(1 / 1.5)}><Minus /></Button>
        <Button variant="ghost" className="w-20 tabular-nums" {...hint("Fit image", undefined, "top")} aria-label={`Fit image, currently ${Math.round(view.scale * 100)}%`} onClick={() => setView(fit)}>
          {Math.round(view.scale * 100)}%
        </Button>
        <Button variant="ghost" size="icon" aria-label="Zoom in" {...hint("Zoom in", undefined, "top")} disabled={view.scale === maxScale} onClick={() => move(1.5)}><Plus /></Button>
      </div>
    </div>
  );
}

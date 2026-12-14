// Hints: rest the pointer on a control and a small label says what it is and which keys do the same.
// One label serves the whole page. A control opts in with hint() from lib/shortcuts.ts, which leaves data-hint and
// data-keys on it; this listens at the document, so a gallery of a thousand tiles costs nothing extra.
//
// The motion follows Linear. The first hint waits, then fades in and grows out of its control. While one is showing,
// or just after, the next is simply there: no wait and no motion, so a sweep along a toolbar reads at once. A click,
// a key or a scroll puts it away, and it leaves faster than it came. The look and the timing are .hint in index.css.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { steps } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

/** How long the pointer rests before the first hint, and how long after one closes the next still comes at once. */
const WAIT = 450, WARM = 300;
/** Space between a control and its hint, and between the hint and the edge of the window. */
const GAP = 6, EDGE = 8;

type Side = "bottom" | "top" | "right" | "left";
interface Tip { el: HTMLElement; label: string; keys?: string; side: Side }

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** The arrow keys are drawn, so all four match: fonts disagree about the size of their arrows. */
const ARROWS: Record<string, [typeof ArrowRight, string]> = {
  "→": [ArrowRight, "Right arrow"], "←": [ArrowLeft, "Left arrow"], "↑": [ArrowUp, "Up arrow"], "↓": [ArrowDown, "Down arrow"],
};

/** Keys as a keyboard prints them, one cap each: "G O" reads G then O. */
export function Keys({ keys, className }: { keys: string; className?: string }) {
  return (
    <span className={cn("flex flex-none items-center gap-1", className)}>
      {steps(keys).map((step, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="text-muted-foreground">then</span>}
          {step.map((k) => {
            const [Arrow, name] = ARROWS[k] || [];
            return <kbd key={k}>{Arrow ? <Arrow aria-label={name} className="inline size-3 align-[-2px] [stroke-width:2]" /> : k}</kbd>;
          })}
        </Fragment>
      ))}
    </span>
  );
}

export function Hints() {
  const [tip, setTip] = useState<Tip | null>(null); // what it says; kept while it fades out
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [host, setHost] = useState<Element>(document.body); // a fullscreen video shows only what is inside it
  const node = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0, closedAt = -Infinity, tabbed = false;
    let shown: HTMLElement | null = null, waiting: HTMLElement | null = null, pressed: HTMLElement | null = null;
    const hinted = (n: EventTarget | null) => (n instanceof Element ? n.closest<HTMLElement>("[data-hint]") : null);
    // An open menu or panel already says what its button is for.
    const silent = (el: HTMLElement) => !el.dataset.hint || el.getAttribute("aria-expanded") === "true" || el.dataset.state === "open";
    const read = (el: HTMLElement): Tip => ({ el, label: el.dataset.hint!, keys: el.dataset.keys, side: (el.dataset.hintSide as Side) || "bottom" });

    // A hint follows its control: Like becomes Unlike under a resting pointer.
    const watch = new MutationObserver(() => {
      if (!shown) return;
      if (silent(shown)) hide(); else setTip(read(shown));
    });
    const show = (el: HTMLElement, now: boolean) => {
      clearTimeout(timer);
      waiting = null;
      shown = el;
      watch.disconnect();
      watch.observe(el, { attributes: true, attributeFilter: ["data-hint", "data-keys", "aria-expanded", "data-state"] });
      setTip(read(el));
      setInstant(now);
      setOpen(true);
    };
    const hide = (cold = false) => {
      clearTimeout(timer);
      waiting = null;
      if (cold) closedAt = -Infinity; // the next hint waits again
      if (!shown) return;
      shown = null;
      watch.disconnect();
      if (!cold) closedAt = performance.now();
      setInstant(false);
      setOpen(false);
    };

    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = hinted(e.target);
      if (el && (el === shown || el === waiting)) return; // still on the same control
      if (!el || el === pressed || silent(el)) return hide();
      if (shown || performance.now() - closedAt < WARM) return show(el, true);
      clearTimeout(timer);
      waiting = el;
      timer = window.setTimeout(() => { if (el.isConnected && !silent(el)) show(el, false); else waiting = null; }, WAIT);
    };
    const out = (e: PointerEvent) => {
      const el = hinted(e.target);
      if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
      if (el === pressed) pressed = null;
      if (el === shown || el === waiting) hide();
    };
    const move = () => { if (shown && !shown.isConnected) hide(); };
    // A pressed control stays quiet until the pointer has left it.
    const down = (e: PointerEvent) => { tabbed = false; pressed = hinted(e.target); hide(true); };
    const key = (e: KeyboardEvent) => { tabbed = e.key === "Tab"; hide(true); };
    // Tab shows the hint of the control it lands on. Focus handed back by a closing menu does not.
    const focus = (e: FocusEvent) => {
      const el = hinted(e.target);
      if (tabbed && el && el === e.target && !silent(el) && el.matches(":focus-visible")) show(el, true);
    };
    const blur = (e: FocusEvent) => { if (shown && hinted(e.target) === shown) hide(true); };
    const away = () => hide(true);
    const full = () => setHost(document.fullscreenElement || document.body);

    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", blur);
    document.addEventListener("scroll", away, { capture: true, passive: true });
    document.addEventListener("fullscreenchange", full);
    window.addEventListener("blur", away);
    return () => {
      clearTimeout(timer);
      watch.disconnect();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", blur);
      document.removeEventListener("scroll", away, true);
      document.removeEventListener("fullscreenchange", full);
      window.removeEventListener("blur", away);
    };
  }, []);

  // Under its control and centred on it, or above when there is no room below. It never leaves the window.
  useLayoutEffect(() => {
    const n = node.current;
    if (!n || !tip || !tip.el.isConnected) return;
    const r = tip.el.getBoundingClientRect(), w = n.offsetWidth, h = n.offsetHeight;
    let side = tip.side;
    if (side === "right" && r.right + GAP + w > innerWidth - EDGE) side = "bottom";
    if (side === "bottom" && r.bottom + GAP + h > innerHeight - EDGE) side = "top";
    else if (side === "top" && r.top - GAP - h < EDGE) side = "bottom";
    const x = clamp(side === "right" ? r.right + GAP : side === "left" ? r.left - GAP - w : r.left + r.width / 2 - w / 2, EDGE, innerWidth - EDGE - w);
    const y = clamp(side === "right" || side === "left" ? r.top + r.height / 2 - h / 2 : side === "top" ? r.top - GAP - h : r.bottom + GAP, EDGE, innerHeight - EDGE - h);
    n.style.left = Math.round(x) + "px";
    n.style.top = Math.round(y) + "px";
    // It grows from the point on its edge nearest the control.
    n.style.transformOrigin = side === "right" ? "0 50%" : side === "left" ? "100% 50%" : `${clamp(r.left + r.width / 2 - x, 0, w)}px ${side === "top" ? "100%" : "0"}`;
  }, [tip, host]);

  return createPortal(
    <div ref={node} aria-hidden className="hint" data-open={open || undefined} data-instant={instant || undefined}>
      {tip && <>{tip.label}{tip.keys && <Keys keys={tip.keys} />}</>}
    </div>,
    host,
  );
}

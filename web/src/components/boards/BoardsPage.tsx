// Moodboards: every top-level board as a framed card: up to four of its pictures, its name, and one gray line.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ago, hasPicture, isTexty, plural } from "@/lib/format";
import type { BoardWithItems, Item } from "@/lib/types";
import { createBoard, useMoody } from "@/lib/store";
import { MiniThumb } from "@/components/media";
import { cn } from "@/lib/utils";

/** Pictures first; a board with none shows its first piece of writing, or whatever it holds. */
function coverItems(items: Item[]) {
  const seen = new Set<string>();
  const once = items.filter((it) => !seen.has(it.id) && seen.add(it.id));
  const pics = once.filter(hasPicture).slice(0, 4);
  if (pics.length) return pics;
  const first = once.find(isTexty) || once[0];
  return first ? [first] : [];
}

const GRID: Record<number, string> = { 2: "grid-cols-2", 3: "grid-cols-[2fr_1fr] grid-rows-2 [&>:first-child]:row-span-2", 4: "grid-cols-2 grid-rows-2" };

function Collage({ items }: { items: Item[] }) {
  const four = coverItems(items);
  return (
    <div className={cn("grid aspect-[4/3] gap-0.5 overflow-hidden", GRID[four.length])}>
      {four.map((it) => <div key={it.id} className="min-h-0 min-w-0 overflow-hidden bg-surface"><MiniThumb item={it} chars={260} textClassName="p-4 text-xs" /></div>)}
      {!four.length && <div className="grid place-items-center bg-surface text-xs text-faint">Empty</div>}
    </div>
  );
}

export function BoardsPage() {
  const boards = useMoody((s) => s.boards);
  const version = useMoody((s) => s.boardsVersion);
  const [items, setItems] = useState<Map<string, Item[]>>(new Map());
  useEffect(() => {
    let live = true;
    const top = useMoody.getState().boards.filter((b) => !b.parent_id);
    // One missing board (deleted elsewhere) must not blank every collage.
    Promise.all(top.map((b) => api<BoardWithItems>(`/boards/${b.id}?deep=1`).catch(() => null)))
      .then((r) => live && setItems(new Map(r.filter((x): x is BoardWithItems => !!x).map((b) => [b.id, b.items]))));
    return () => { live = false; };
  }, [version, boards.length]);

  return (
    <section className="pb-24">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1 className="m-0 text-xl font-medium tracking-tight text-ink">Moodboards</h1>
        <Button variant="default" onClick={createBoard}>Create board</Button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-5">
        {boards.filter((b) => !b.parent_id).map((b) => (
          <a key={b.id} href={`#board/${b.id}`} title={b.description || undefined} className="block min-w-0 border p-2.5 transition-colors hover:border-ink">
            {items.has(b.id) ? <Collage items={items.get(b.id)!} /> : <div className="aspect-[4/3] bg-surface" />}
            <div className="truncate px-0.5 pt-3 text-[15px] font-medium text-ink">{b.name}</div>
            <div className="truncate px-0.5 pt-0.5 pb-1 text-xs text-muted-foreground tabular-nums">
              {[plural(b.total, "item"), b.children.length && plural(b.children.length, "section"), ago(b.updated_at)].filter(Boolean).join(" · ")}
            </div>
          </a>
        ))}
      </div>
      {!boards.length && <p className="text-muted-foreground">No boards yet.</p>}
    </section>
  );
}

// Moodboards: every top-level board as a card with a three-picture collage, its sections and when it last changed.
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import type { BoardWithItems } from "@/lib/types";
import { boardName, createBoard, go, useMoody } from "@/lib/store";
import { MiniThumb } from "@/components/media";

function Collage({ items }: { items: BoardWithItems["items"] }) {
  const three = items.slice(0, 3);
  return (
    <div className="grid aspect-[4/3] grid-cols-[2fr_1fr] grid-rows-2 gap-0.5 overflow-hidden rounded-md bg-surface transition-transform duration-[180ms] ease-moody group-hover/card:-translate-y-0.5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="overflow-hidden bg-surface-2 first:row-span-2">
          {three[i] && <MiniThumb item={three[i]} chars={240} />}
        </div>
      ))}
    </div>
  );
}

export function BoardsPage() {
  const boards = useMoody((s) => s.boards);
  const version = useMoody((s) => s.boardsVersion);
  const [full, setFull] = useState<BoardWithItems[]>([]);
  useEffect(() => {
    let live = true;
    const top = useMoody.getState().boards.filter((b) => !b.parent_id);
    // One missing board (deleted elsewhere) must not blank every collage.
    Promise.all(top.map((b) => api<BoardWithItems>(`/boards/${b.id}?deep=1`).catch(() => null)))
      .then((r) => live && setFull(r.filter((x): x is BoardWithItems => !!x)));
    return () => { live = false; };
  }, [version, boards.length]);

  return (
    <section>
      <div className="flex items-center justify-between gap-3 px-1 pt-4">
        <h1 className="m-0 text-2xl font-medium tracking-tight">Moodboards</h1>
        <Button variant="default" onClick={createBoard}>Create board</Button>
      </div>
      <p className="mx-1 mt-2 mb-5 text-muted-foreground">
        A board gathers work around one feeling. Boards nest: open a board and add sections, or drag a board onto another in the sidebar to put it inside.
      </p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-5 gap-y-6 px-1 pb-8">
        {full.map((b) => (
          <div key={b.id} role="link" tabIndex={0} onClick={() => go("board/" + b.id)} onKeyDown={(e) => { if (e.key === "Enter") go("board/" + b.id); }} className="group/card min-w-0 cursor-pointer">
            <Collage items={b.items} />
            <div className="flex flex-col gap-0.5 px-1 pt-3">
              <b className="text-lg font-semibold tracking-tight">{b.name}</b>
              <span className="text-sm text-muted-foreground">
                {b.total} saved{b.children.length ? ` · ${b.children.length} ${b.children.length === 1 ? "section" : "sections"}` : ""} · {ago(b.updated_at)}
              </span>
            </div>
            {b.children.length ? (
              <div className="mx-1 mt-2 flex flex-wrap gap-1">
                {b.children.map((id) => (
                  <Badge key={id} asChild variant="muted" className="px-3">
                    <a href={`#board/${id}`} onClick={(e) => e.stopPropagation()}>{boardName(id)}</a>
                  </Badge>
                ))}
              </div>
            ) : b.description ? (
              <div className="mx-1 mt-1 line-clamp-2 text-sm text-muted-foreground">{b.description}</div>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

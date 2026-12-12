// Real MoodyBoards content for the workbench previews: the board tree, the biggest project with its sections,
// and every top-level board's first pictures for its cover. Reads the same API as the app (proxied by Vite in
// dev). With no server (a static publish), the previews fall back to quiet placeholders.
import { useEffect, useState } from "react";
import type { Board, BoardWithItems, Item } from "@/lib/types";

export interface Library {
  boards: Board[];
  project: BoardWithItems | null;
  covers: { board: Board; items: Item[] }[];
  /** board id → itself and every board under it */
  subtree: Map<string, Set<string>>;
  ready: boolean;
}

export async function get<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(path);
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

export const hasPicture = (it: Item) => it.kind === "image" || it.kind === "video" || (it.kind === "audio" && !!it.thumb_url) || (it.kind === "song" && !!it.thumb_url);

function subtrees(boards: Board[]) {
  const kids = new Map<string, string[]>();
  for (const b of boards) if (b.parent_id) kids.set(b.parent_id, [...(kids.get(b.parent_id) || []), b.id]);
  const out = new Map<string, Set<string>>();
  const walk = (id: string): Set<string> => {
    if (out.has(id)) return out.get(id)!;
    const s = new Set([id]);
    for (const k of kids.get(id) || []) for (const x of walk(k)) s.add(x);
    out.set(id, s);
    return s;
  };
  boards.forEach((b) => walk(b.id));
  return out;
}

export function useLibrary(): Library {
  const [lib, setLib] = useState<Library>({ boards: [], project: null, covers: [], subtree: new Map(), ready: false });
  useEffect(() => {
    let live = true;
    (async () => {
      const boards = (await get<Board[]>("/api/boards")) || [];
      const top = boards.filter((b) => !b.parent_id);
      // The project to dress up: the top-level board with the most sections (Out of This Skin today).
      const pick = [...top].sort((a, b) => b.children.length - a.children.length || b.total - a.total)[0];
      const deep = await Promise.all(top.map((b) => get<BoardWithItems>(`/api/boards/${b.id}?deep=1`)));
      if (!live) return;
      const covers = top.map((board, i) => ({ board, items: deep[i]?.items || [] }));
      setLib({
        boards,
        project: pick ? deep[top.indexOf(pick)] : null,
        covers,
        subtree: subtrees(boards),
        ready: true,
      });
    })();
    return () => { live = false; };
  }, []);
  return lib;
}

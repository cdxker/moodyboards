// The top of an open board: where it sits (breadcrumb), its name and description, its sections, and actions.
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { addSection, boardById, deleteBoard, describeBoard, exportBoard, openPicker, renameBoard, useMoody } from "@/lib/store";
import type { Board } from "@/lib/types";

export function BoardHeader() {
  const bd = useMoody((s) => s.boardData);
  const boards = useMoody((s) => s.boards);
  const status = useMoody((s) => s.boardStatus);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  useEffect(() => { setName(bd?.name || ""); setDesc(bd?.description || ""); }, [bd?.id, bd?.name, bd?.description]);
  if (!bd) return null;

  const anc: Board[] = [];
  for (let b = boardById(bd.parent_id); b; b = boardById(b.parent_id)) anc.unshift(b);
  const kids = bd.children.map((id) => boards.find((b) => b.id === id)).filter(Boolean) as Board[];

  return (
    <div className="my-1 grid gap-5 rounded-md border bg-background p-5 shadow-rest lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        {anc.length > 0 && (
          <Breadcrumb className="mb-1">
            <BreadcrumbList className="gap-1 text-sm sm:gap-1">
              {anc.map((b) => (
                <span key={b.id} className="contents">
                  <BreadcrumbItem><BreadcrumbLink href={`#board/${b.id}`} className="hover:underline">{b.name}</BreadcrumbLink></BreadcrumbItem>
                  <BreadcrumbSeparator>/</BreadcrumbSeparator>
                </span>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
        )}
        <input
          aria-label="Board name"
          spellCheck={false}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => renameBoard(name)}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          className="w-full border-0 bg-transparent p-0 text-2xl font-medium tracking-tight outline-none"
        />
        <textarea
          aria-label="Board description"
          rows={2}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          onBlur={() => describeBoard(desc)}
          placeholder="What this board feels like"
          className="w-full resize-none border-0 bg-transparent pt-2 text-md text-muted-foreground outline-none placeholder:text-faint"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {kids.length > 0 && <span className="mr-1 text-xs font-medium text-muted-foreground">Sections</span>}
          {kids.map((b) => (
            <Badge key={b.id} asChild variant="muted" size="md" className="pr-1 text-foreground hover:bg-brand-soft hover:text-brand-text">
              <a href={`#board/${b.id}`}>
                {b.name}
                <span className="h-[18px] min-w-[18px] rounded-full bg-surface-2 px-1.5 text-center text-xs leading-[18px] font-semibold text-muted-foreground">{b.total}</span>
              </a>
            </Badge>
          ))}
          <Button size="sm" variant="ghost" onClick={addSection}><Plus />{kids.length ? "Section" : "Add a section"}</Button>
        </div>
      </div>
      <div className="flex flex-col gap-2 self-start rounded-md bg-surface p-3">
        <div className="flex items-center gap-2">
          <span className="w-16 flex-none text-sm text-muted-foreground">Export</span>
          <Button size="sm" className="flex-1 bg-background hover:bg-surface-2" onClick={() => exportBoard(false)}>PDF</Button>
          <Button size="sm" className="flex-1 bg-background hover:bg-surface-2" onClick={() => exportBoard(true)}>reMarkable</Button>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-16 flex-none text-sm text-muted-foreground">Board</span>
          <Button size="sm" className="flex-1 bg-background hover:bg-surface-2" title="Put this board inside another one, as a section"
            onClick={(e) => openPicker(e.currentTarget.getBoundingClientRect(), [bd.id], "nest")}>Move to…</Button>
          <Button size="sm" variant="destructive" className="flex-1 bg-background hover:bg-surface-2" onClick={deleteBoard}>Delete</Button>
        </div>
        {status && (
          <p className="m-0 min-h-[1em] text-sm text-brand-text">
            {status.href ? <a href={status.href} target="_blank" rel="noreferrer" className="underline">{status.text}</a> : status.text}
          </p>
        )}
      </div>
    </div>
  );
}

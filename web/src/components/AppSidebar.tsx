// The sidebar: Organize, Moodboards, and the board tree, as plain words on paper. Sections indent under their
// project along a 1px guide and fold with the caret. Drag a board onto another to nest it, or onto "Boards" to move
// it to the top level; ⋯ or a right click on a board has everything else.
import { useRef, useState } from "react";
import { ChevronDown, Keyboard, Moon, Plus, RefreshCw, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { BoardMenu } from "@/components/boards/BoardMenu";
import { cn } from "@/lib/utils";
import { hint } from "@/lib/shortcuts";
import { prefs, boardPath, createBoard, nestBoard, reindex, subtreeIds, toggleOpen, toggleTheme, useMoody } from "@/lib/store";

const PAD = 20;      // the sidebar's left edge
const INDENT = 14;   // one level of the tree

/** Where you are: ink, with a small dot in the margin. */
function Here() {
  return <span aria-hidden className="absolute top-1/2 left-2 size-[5px] -translate-y-1/2 rounded-full bg-ink" />;
}

function BoardTree() {
  const boards = useMoody((s) => s.boards);
  const open = useMoody((s) => s.open);
  const current = useMoody((s) => (s.route.name === "board" ? s.board : null));
  const target = useMoody((s) => s.target);
  const { setOpenMobile } = useSidebar();
  const [expanded, setExpanded] = useState(false);
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null); // a board id, or "top"
  const [menu, setMenu] = useState<string | null>(null);

  const byId = new Map(boards.map((b) => [b.id, b]));
  const shown = boards.filter((b) => {
    for (let p = b.parent_id ? byId.get(b.parent_id) : undefined; p; p = p.parent_id ? byId.get(p.parent_id) : undefined) if (!open.has(p.id)) return false;
    return true;
  });
  const canDrop = (id: string) => !!drag.current && !subtreeIds(drag.current).includes(id);
  const end = () => { drag.current = null; setOver(null); };
  const dropping = "outline-1 -outline-offset-1 outline-dashed outline-ink";

  return (
    <nav aria-label="Boards" className="pb-4">
      <div
        title="Drop a board here to move it to the top level"
        onDragOver={(e) => { if (drag.current) { e.preventDefault(); setOver("top"); } }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); const id = drag.current; end(); if (id) nestBoard(id, null); }}
        className={cn("mt-5 flex h-8 items-center justify-between pr-3 pl-5 text-xs text-faint", over === "top" && dropping)}
      >
        <button className="flex items-center gap-1 text-muted-foreground hover:text-ink" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          All boards <ChevronDown className={cn("size-3", !expanded && "-rotate-90")} />
        </button>
        <Button variant="ghost" size="icon-xs" {...hint("New board")} aria-label="New board" onClick={() => { setOpenMobile(false); createBoard(); }}><Plus className="size-3.5" /></Button>
      </div>
      {expanded && shown.length === 0 && <p className="m-0 px-5 text-sm text-muted-foreground">None yet</p>}
      <ul hidden={!expanded} className="m-0 list-none p-0">
        {shown.map((b) => {
          const here = current === b.id;
          return (
            <li
              key={b.id}
              onContextMenu={(e) => { e.preventDefault(); setMenu(b.id); }}
              onDragOver={(e) => { if (canDrop(b.id)) { e.preventDefault(); setOver(b.id); } }}
              onDragLeave={() => setOver((o) => (o === b.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); const id = drag.current; end(); if (id && id !== b.id) nestBoard(id, b.id); }}
              className={cn("group/row relative flex h-7 items-center", over === b.id && dropping)}
              style={{ paddingLeft: PAD + b.depth * INDENT }}
            >
              {here && <Here />}
              {/* one guide per level above, under each ancestor's caret */}
              {Array.from({ length: b.depth }, (_, i) => (
                <span key={i} aria-hidden className="absolute inset-y-0 w-px bg-border" style={{ left: PAD + i * INDENT + 5 }} />
              ))}
              {b.children.length ? (
                <button
                  type="button"
                  aria-label={`${open.has(b.id) ? "Collapse" : "Expand"} ${b.name}`}
                  aria-expanded={open.has(b.id)}
                  onClick={() => toggleOpen(b.id)}
                  className="relative grid size-3 flex-none place-items-center text-faint after:absolute after:-inset-2 hover:text-ink"
                >
                  <ChevronDown className={cn("size-[11px] transition-transform [stroke-width:2]", !open.has(b.id) && "-rotate-90")} />
                </button>
              ) : <span className="w-3 flex-none" />}
              <a
                href={`#board/${b.id}`}
                draggable
                title={boardPath(b.id) + (b.description ? "\n" + b.description : "")}
                aria-current={here ? "page" : undefined}
                onClick={() => setOpenMobile(false)}
                onDragStart={(e) => { drag.current = b.id; e.dataTransfer.effectAllowed = "move"; }}
                onDragEnd={end}
                className={cn("relative z-1 flex h-full min-w-0 flex-1 items-center pl-1.5 text-sm transition-colors", here ? "font-medium text-ink" : "text-muted-foreground hover:text-ink", drag.current === b.id && "opacity-40")}
              >
                <span className="truncate">{b.name}</span>
              </a>
              {target === b.id && <span title="Last board you saved to (B saves here)" className="flex-none pl-1.5 font-mono text-[10px] text-faint">B</span>}
              <span className={cn(
                "flex-none pr-4 pl-2 text-xs text-faint tabular-nums group-focus-within/row:invisible group-hover/row:invisible [@media(hover:none)]:visible! [@media(hover:none)]:pr-10",
                menu === b.id && "invisible",
              )}>{b.total.toLocaleString()}</span>
              <BoardMenu
                board={b}
                open={menu === b.id}
                onOpenChange={(o) => setMenu(o ? b.id : null)}
                className="absolute right-2 z-1 grid size-6 place-items-center rounded-xs text-muted-foreground opacity-0 group-hover/row:opacity-100 hover:text-ink focus-visible:opacity-100 data-[state=open]:text-ink data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
              />
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppSidebar() {
  const current = useMoody((s) => s.board);
  const boards = useMoody((s) => s.boards);
  const recent = prefs.get<string[]>("recentBoards", []).flatMap(id => boards.filter(b => b.id === id));
  const theme = useMoody((s) => s.theme);
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="h-14 flex-row items-center justify-between gap-1 p-0 pr-2.5 pl-5">
        <a href="#journal" onClick={() => setOpenMobile(false)} className="text-[15px] font-semibold tracking-tight whitespace-nowrap text-ink">MoodyBoards</a>
        <SidebarTrigger {...hint("Hide sidebar", "sidebar")} aria-label="Hide sidebar" />
      </SidebarHeader>
      <SidebarContent className="gap-0 pt-3 [scrollbar-width:none]">
        {recent.length > 0 && <nav aria-label="Recently visited">
          <p className="px-5 py-2 text-xs text-muted-foreground">Recently visited</p>
          {recent.map(b => <a key={b.id} href={`#board/${b.id}`} title={boardPath(b.id)}
            onClick={() => setOpenMobile(false)} aria-current={current === b.id ? "page" : undefined}
            className="relative block truncate px-5 py-1 text-sm text-muted-foreground hover:text-ink aria-[current=page]:text-ink">
            {current === b.id && <Here />}{b.name}
          </a>)}
        </nav>}
        <BoardTree />
      </SidebarContent>
      <SidebarFooter className="flex-row items-center gap-1 border-t px-5 py-2">
        <Button variant="word" size="word" {...hint(theme === "dark" ? "Switch to light" : "Switch to dark", "theme")} onClick={toggleTheme} className="mr-auto gap-2">
          {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}{theme === "dark" ? "Light" : "Dark"}
        </Button>
        <Button variant="ghost" size="icon-sm" {...hint("Rescan for new work")} aria-label="Rescan" onClick={reindex}><RefreshCw className="size-3.5" /></Button>
        <Button variant="ghost" size="icon-sm" {...hint("Keyboard shortcuts", "help")} aria-label="Shortcuts" onClick={() => { setOpenMobile(false); useMoody.setState({ keysOpen: true }); }}><Keyboard className="size-4" /></Button>
      </SidebarFooter>
    </Sidebar>
  );
}

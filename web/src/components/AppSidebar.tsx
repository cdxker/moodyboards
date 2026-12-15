// Only top-level boards belong in the sidebar. Sections stay inside their boards.
import { useRef, useState } from "react";
import { Keyboard, Moon, Plus, RefreshCw, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { BoardMenu } from "@/components/boards/BoardMenu";
import { cn } from "@/lib/utils";
import { useShorts } from "@/lib/shorts";
import { hint, SHORTCUTS } from "@/lib/shortcuts";
import { boardPath, createBoard, nestBoard, reindex, subtreeIds, toggleTheme, useMoody } from "@/lib/store";

/** Where you are: ink, with a small dot in the margin. */
function Here() {
  return <span aria-hidden className="absolute top-1/2 left-2 size-[5px] -translate-y-1/2 rounded-full bg-ink" />;
}

function BoardList() {
  const boards = useMoody((s) => s.boards);
  const current = useMoody((s) => (s.route.name === "board" ? s.board : null));
  const target = useMoody((s) => s.target);
  const { setOpenMobile } = useSidebar();
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);

  const shown = boards.filter((b) => !b.parent_id);
  const canDrop = (id: string) => !!drag.current && !subtreeIds(drag.current).includes(id);
  const end = () => { drag.current = null; setOver(null); };
  const dropping = "outline-1 -outline-offset-1 outline-dashed outline-ink";

  return (
    <nav aria-label="Boards" className="pb-4">
      <div className="mt-5 flex h-8 items-center justify-between pr-3 pl-5 text-xs text-faint">
        Boards
        <Button variant="ghost" size="icon-xs" {...hint("New board")} aria-label="New board" onClick={() => { setOpenMobile(false); createBoard(); }}><Plus className="size-3.5" /></Button>
      </div>
      {shown.length === 0 && <p className="m-0 px-5 text-sm text-muted-foreground">None yet</p>}
      <ul className="m-0 list-none p-0">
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
            >
              {here && <Here />}
              <a
                href={`#board/${b.id}`}
                draggable
                title={boardPath(b.id) + (b.description ? "\n" + b.description : "")}
                aria-current={here ? "page" : undefined}
                onClick={() => setOpenMobile(false)}
                onDragStart={(e) => { drag.current = b.id; e.dataTransfer.effectAllowed = "move"; }}
                onDragEnd={end}
                className={cn("relative z-1 flex h-full min-w-0 flex-1 items-center pl-5 text-sm transition-colors", here ? "font-medium text-ink" : "text-muted-foreground hover:text-ink", drag.current === b.id && "opacity-40")}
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
  const route = useMoody((s) => s.route.name);
  const theme = useMoody((s) => s.theme);
  const waiting = useShorts((s) => s.waiting);
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="h-14 flex-row items-center justify-between gap-1 p-0 pr-2.5 pl-5">
        <a href="#journal" onClick={() => setOpenMobile(false)} className="text-[15px] font-semibold tracking-tight whitespace-nowrap text-ink">MoodyBoards</a>
        <SidebarTrigger {...hint("Hide sidebar", "sidebar")} aria-label="Hide sidebar" />
      </SidebarHeader>
      <SidebarContent className="gap-0 pt-3 [scrollbar-width:none]">
        <nav aria-label="Places">
          {([["organize", "Organize"], ["journal", "Journal"], ["shorts", "Shorts"], ["boards", "Moodboards"]] as const).map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={route === id ? "page" : undefined} {...hint(SHORTCUTS[id].label, id, "right")} onClick={() => setOpenMobile(false)}
              className={cn("relative flex h-7 items-center pl-5 text-sm transition-colors", route === id ? "font-medium text-ink" : "text-muted-foreground hover:text-ink")}>
              {route === id && <Here />}{label}
              {id === "shorts" && waiting > 0 && <span className="ml-auto pr-4 text-xs font-normal text-faint tabular-nums">{waiting}</span>}
            </a>
          ))}
        </nav>
        <BoardList />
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

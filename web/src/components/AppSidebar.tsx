// The sidebar: Organize, Moodboards, and the board tree. Sections indent under their project and fold with the
// caret. Drag a board onto another to nest it, or onto "Boards" to move it to the top level.
import { useRef, useState } from "react";
import { ChevronDown, Keyboard, LayoutGrid, Moon, RefreshCw, Sun, Layers } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuBadge,
  SidebarMenuButton, SidebarMenuItem, SidebarTrigger,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { boardPath, nestBoard, reindex, subtreeIds, toggleOpen, toggleTheme, useMoody } from "@/lib/store";

const navActive = "data-[active=true]:bg-brand-soft data-[active=true]:text-brand-text data-[active=true]:font-medium";

function BoardTree() {
  const boards = useMoody((s) => s.boards);
  const open = useMoody((s) => s.open);
  const current = useMoody((s) => (s.route.name === "board" ? s.board : null));
  const target = useMoody((s) => s.target);
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null); // a board id, or "top"

  const byId = new Map(boards.map((b) => [b.id, b]));
  const shown = boards.filter((b) => {
    for (let p = b.parent_id ? byId.get(b.parent_id) : undefined; p; p = p.parent_id ? byId.get(p.parent_id) : undefined) if (!open.has(p.id)) return false;
    return true;
  });
  const canDrop = (id: string) => !!drag.current && !subtreeIds(drag.current).includes(id);
  const end = () => { drag.current = null; setOver(null); };

  return (
    <SidebarGroup className="px-3 py-0">
      <SidebarGroupLabel
        title="Drop a board here to move it to the top level"
        onDragOver={(e) => { if (drag.current) { e.preventDefault(); setOver("top"); } }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); const id = drag.current; end(); if (id) nestBoard(id, null); }}
        className={cn("mt-3 h-auto px-3 pt-2 pb-2 text-xs font-medium text-muted-foreground", over === "top" && "outline-2 -outline-offset-2 outline-dashed outline-brand")}
      >
        Boards
      </SidebarGroupLabel>
      <SidebarMenu className="gap-0">
        {shown.length === 0 && <p className="px-3 text-[12.5px] text-muted-foreground">None yet</p>}
        {shown.map((b) => (
          <SidebarMenuItem key={b.id}>
            <SidebarMenuButton
              asChild
              size="sm"
              isActive={current === b.id}
              className={cn(navActive, "h-8 gap-2 pr-8 text-sm", over === b.id && "outline-2 -outline-offset-2 outline-dashed outline-brand")}
              style={{ paddingLeft: 12 + b.depth * 14 }}
            >
              <a
                href={`#board/${b.id}`}
                draggable
                onDragStart={(e) => { drag.current = b.id; e.dataTransfer.effectAllowed = "move"; }}
                onDragOver={(e) => { if (canDrop(b.id)) { e.preventDefault(); setOver(b.id); } }}
                onDragLeave={() => setOver((o) => (o === b.id ? null : o))}
                onDrop={(e) => { e.preventDefault(); const id = drag.current; end(); if (id && id !== b.id) nestBoard(id, b.id); }}
                onDragEnd={end}
                className={cn(drag.current === b.id && "opacity-40")}
              >
                {b.children.length ? (
                  <button
                    type="button"
                    aria-label={open.has(b.id) ? "Collapse" : "Expand"}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleOpen(b.id); }}
                    className="-mx-1 grid size-4 flex-none place-items-center rounded-xs text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                  >
                    <ChevronDown className={cn("size-3.5 transition-transform [stroke-width:2]", !open.has(b.id) && "-rotate-90")} />
                  </button>
                ) : (
                  <span
                    title={target === b.id ? "Last board you saved to (B saves here)" : undefined}
                    className={cn("size-1.5 flex-none rounded-full", target === b.id ? "bg-brand" : "bg-surface-2")}
                  />
                )}
                <span className="min-w-0 flex-1 truncate" title={boardPath(b.id)}>{b.name}</span>
              </a>
            </SidebarMenuButton>
            <SidebarMenuBadge className="text-xs font-normal text-muted-foreground">{b.total}</SidebarMenuBadge>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}

export function AppSidebar() {
  const route = useMoody((s) => s.route.name);
  const theme = useMoody((s) => s.theme);
  return (
    <Sidebar collapsible="offcanvas" className="border-r-0">
      <SidebarHeader className="flex-row items-center gap-1 px-3 pt-6 pb-5">
        <SidebarTrigger title="Hide sidebar ([)" aria-label="Hide sidebar" className="size-10 [&_svg]:size-5" />
        <a href="#organize" className="text-xl font-medium tracking-tight whitespace-nowrap">MoodyBoards</a>
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <SidebarGroup className="px-3 py-0">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={route === "organize"} className={cn(navActive, "h-10 gap-3 text-md [&_svg]:size-5")}>
                <a href="#organize"><LayoutGrid />Organize</a>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={route === "boards" || route === "board"} className={cn(navActive, "h-10 gap-3 text-md [&_svg]:size-5")}>
                <a href="#boards"><Layers />Moodboards</a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <BoardTree />
      </SidebarContent>
      <SidebarFooter className="px-3 pb-3">
        <SidebarMenu>
          {[
            { label: "Rescan", Icon: RefreshCw, onClick: reindex },
            { label: theme === "dark" ? "Light Mode" : "Dark Mode", Icon: theme === "dark" ? Sun : Moon, onClick: toggleTheme },
            { label: "Shortcuts", Icon: Keyboard, onClick: () => useMoody.setState({ keysOpen: true }) },
          ].map(({ label, Icon, onClick }) => (
            <SidebarMenuItem key={label}>
              <SidebarMenuButton onClick={onClick} className="h-10 gap-3 text-md [&_svg]:size-5"><Icon />{label}</SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

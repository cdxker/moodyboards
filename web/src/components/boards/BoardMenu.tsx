// Everything you can do to a board: the ⋯ on its row in the sidebar, or a right click on the row.
import { useRef } from "react";
import { MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { addSection, deleteBoard, describeBoard, exportBoard, openPicker, renameBoard, setBoardKind } from "@/lib/store";
import type { Board } from "@/lib/types";
import { hint } from "@/lib/shortcuts";

export function BoardMenu({ board: b, open, onOpenChange, className }: { board: Board; open: boolean; onOpenChange: (o: boolean) => void; className?: string }) {
  const { isMobile, setOpenMobile } = useSidebar();
  const trigger = useRef<HTMLButtonElement>(null);
  // Dialogs and the picker take focus, so they open after the menu (and, on a phone, the sidebar sheet) has let go of it.
  const then = (fn: () => void) => () => {
    if (isMobile) setOpenMobile(false);
    setTimeout(fn, isMobile ? 350 : 0);
  };
  const move = () => {
    const rect = isMobile ? null : trigger.current?.getBoundingClientRect() || null;
    then(() => openPicker(rect, [b.id], "nest"))();
  };
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger ref={trigger} aria-label={`Actions for ${b.name}`} {...hint("Board actions")} className={className}>
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[200px]" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem onSelect={then(() => renameBoard(b.id))}>Rename…</DropdownMenuItem>
        <DropdownMenuItem onSelect={then(() => describeBoard(b.id))}>{b.description ? "Edit description…" : "Add description…"}</DropdownMenuItem>
        <DropdownMenuItem onSelect={then(() => addSection(b.id))}>Add section…</DropdownMenuItem>
        <DropdownMenuItem onSelect={move}>Move to…</DropdownMenuItem>
        <DropdownMenuItem onSelect={then(() => setBoardKind(b.id, b.kind === "storyboard" ? "" : "storyboard"))}>{b.kind === "storyboard" ? "Show as a gallery" : "Show as a storyboard"}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={then(() => exportBoard(b.id, false))}>Export PDF</DropdownMenuItem>
        <DropdownMenuItem onSelect={then(() => exportBoard(b.id, true))}>Send to reMarkable</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={then(() => deleteBoard(b.id))}>Delete…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Choose a board: to save to, to move a selection to, or to put a board inside. Search matches the whole path,
// so "storyboard" finds "Out of This Skin / Storyboard"; Enter picks the highlighted row.
import { useMemo, useRef, useState } from "react";
import { LayoutGrid, Plus } from "lucide-react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { thumbUrl } from "@/lib/api";
import {
  boardPath, closePicker, pickBoard, pickNewBoard, pickTopLevel, subtreeIds, useMoody, type PickerMode,
} from "@/lib/store";

const TITLE: Record<PickerMode, string> = { save: "Save to board", move: "Move to board", nest: "Put this board inside" };
const VERB: Record<PickerMode, string> = { save: "Save", move: "Move", nest: "Put here" };

function Cover({ id }: { id: string | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="grid size-12 flex-none place-items-center overflow-hidden rounded-sm bg-surface-2 text-muted-foreground">
      {id && !broken && <img src={thumbUrl(id)} alt="" onError={() => setBroken(true)} className="block size-full object-cover" />}
    </span>
  );
}

export function BoardPicker() {
  const picker = useMoody((s) => s.picker);
  const boards = useMoody((s) => s.boards);
  const detailBoards = useMoody((s) => s.detailItem?.boards);
  const items = useMoody((s) => s.items);
  const [q, setQ] = useState("");
  const rectRef = useRef<{ getBoundingClientRect: () => DOMRect }>({ getBoundingClientRect: () => new DOMRect() });

  if (picker) {
    const r = picker.rect || new DOMRect(innerWidth / 2 - 150, innerHeight / 3, 0, 0);
    rectRef.current = { getBoundingClientRect: () => r };
  }

  // Which boards the one item being saved is already on, to mark them Saved.
  const savedOn = useMemo(() => {
    if (!picker || picker.ids.length !== 1) return new Set<string>();
    const id = picker.ids[0];
    const fromDetail = useMoody.getState().detail?.id === id ? detailBoards?.map((b) => b.id) : undefined;
    return new Set(fromDetail || items.find((x) => x.id === id)?.board_ids || []);
  }, [picker, detailBoards, items]);

  const list = useMemo(() => {
    if (!picker) return [];
    const skip = picker.mode === "nest" ? new Set(subtreeIds(picker.ids[0])) : new Set<string>();
    const ql = q.toLowerCase();
    return boards.filter((b) => !skip.has(b.id) && (!ql || boardPath(b.id).toLowerCase().includes(ql)));
  }, [picker, boards, q]);

  const close = (open: boolean) => { if (!open) { closePicker(); setQ(""); } };
  const mode = picker?.mode || "save";

  return (
    <Popover open={!!picker} onOpenChange={close}>
      <PopoverAnchor virtualRef={rectRef} />
      <PopoverContent align="start" className="w-[300px] rounded-lg p-0 shadow-lift" onOpenAutoFocus={(e) => e.preventDefault()}>
        <Command shouldFilter={false} className="rounded-lg">
          <div className="pt-4 pb-1 text-center text-md font-semibold">{TITLE[mode]}</div>
          <CommandInput autoFocus value={q} onValueChange={setQ} placeholder="Search boards" />
          <CommandList className="max-h-[min(340px,calc(100vh-160px))]">
            <CommandEmpty className="px-3 py-2 text-left text-sm text-muted-foreground">No board called that yet.</CommandEmpty>
            <CommandGroup>
              {list.map((b) => (
                <CommandItem key={b.id} value={b.id} onSelect={() => { setQ(""); pickBoard(b.id); }} className="group/row gap-3 rounded-sm py-1 pr-2" style={{ paddingLeft: q ? 4 : 4 + b.depth * 16 }}>
                  <Cover id={b.cover_id} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-md font-medium">{b.name}</span>
                    {q && b.path.length > 0 && <span className="truncate text-xs text-muted-foreground">in {b.path.join(" / ")}</span>}
                  </span>
                  {mode === "save" && savedOn.has(b.id)
                    ? <span className="pr-2 text-sm text-muted-foreground">Saved</span>
                    : <span className="absolute right-2 rounded-full bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground opacity-0 group-hover/row:opacity-100 group-data-[selected=true]/row:opacity-100">{VERB[mode]}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <CommandSeparator />
          <CommandGroup>
            {mode === "nest" ? (
              <CommandItem value="__top" onSelect={() => { setQ(""); pickTopLevel(); }} className="gap-3 rounded-sm py-1 pl-1 font-semibold">
                <span className="grid size-12 place-items-center rounded-sm bg-surface-2 text-muted-foreground"><LayoutGrid className="size-5" /></span>
                Top level, not inside anything
              </CommandItem>
            ) : (
              <CommandItem value="__new" onSelect={() => { const v = q; setQ(""); pickNewBoard(v); }} className="gap-3 rounded-sm py-1 pl-1 font-semibold">
                <span className="grid size-12 place-items-center rounded-sm bg-surface-2 text-muted-foreground"><Plus className="size-5" /></span>
                Create board
              </CommandItem>
            )}
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

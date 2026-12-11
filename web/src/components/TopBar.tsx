// Search across the library (with the active filters as chips), and the layout + size menu.
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { kindName } from "@/lib/format";
import type { Size, View } from "@/lib/types";
import { setFilter, setSize, setView, useMoody, type Filters } from "@/lib/store";
import { FullIcon, SquareIcon, StaggeredIcon } from "@/components/icons";

const VIEWS: { value: View; label: string; title: string; Icon: typeof StaggeredIcon }[] = [
  { value: "masonry", label: "Staggered", title: "Staggered", Icon: StaggeredIcon },
  { value: "square", label: "Square", title: "Square grid", Icon: SquareIcon },
  { value: "full", label: "Full", title: "Full pictures in even rows", Icon: FullIcon },
];
const SIZES: { value: Size; label: string }[] = [
  { value: "tiny", label: "Tiny" }, { value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" },
];

/** Layout + size, Midjourney-style: three layout buttons, and a chevron for the menu with sizes. */
export function ViewControls() {
  const view = useMoody((s) => s.view);
  const size = useMoody((s) => s.size);
  return (
    <div className="flex h-12 flex-none items-center gap-0.5 rounded-md border bg-background px-1 shadow-rest">
      <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as View)} className="hidden gap-0.5 md:flex">
        {VIEWS.map(({ value, title, Icon }) => (
          <ToggleGroupItem
            key={value}
            value={value}
            title={title}
            aria-label={title}
            className="size-10 rounded-sm text-muted-foreground hover:text-foreground data-[state=on]:bg-transparent data-[state=on]:text-brand [&_svg]:size-5"
          >
            <Icon />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" title="Layout and size" aria-label="Layout and size" className="w-7 rounded-sm data-[state=open]:bg-accent data-[state=open]:text-foreground">
            <ChevronDown className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[200px]">
          <DropdownMenuLabel className="text-sm font-medium text-faint">Layout</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={view} onValueChange={(v) => setView(v as View)}>
            {VIEWS.map((v) => <DropdownMenuRadioItem key={v.value} value={v.value}>{v.label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-sm font-medium text-faint">Size</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={size} onValueChange={(v) => setSize(v as Size)}>
            {SIZES.map((s) => <DropdownMenuRadioItem key={s.value} value={s.value}>{s.label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function FilterChips() {
  const f = useMoody((s) => s.f);
  const chips: [keyof Filters, string][] = [];
  if (f.kind) chips.push(["kind", kindName(f.kind, 2)]);
  if (f.project) chips.push(["project", f.project]);
  if (f.tag) chips.push(["tag", "#" + f.tag]);
  return (
    <span className="flex flex-nowrap gap-1 overflow-hidden">
      {chips.map(([k, label]) => (
        <Badge key={k} variant="soft" size="md" className="pr-1">
          {label}
          <button type="button" aria-label="Remove filter" onClick={() => setFilter(k, null as never)} className="grid size-5 place-items-center rounded-full hover:bg-brand/20">
            <X className="size-3 [stroke-width:2]" />
          </button>
        </Badge>
      ))}
    </span>
  );
}

function SearchBox() {
  const query = useMoody((s) => s.f.query);
  const [value, setValue] = useState(query);
  const t = useRef<number>(0);
  useEffect(() => setValue(query), [query]);
  return (
    <div className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-md border bg-background pr-2 pl-4 shadow-rest">
      <Search className="size-5 flex-none text-muted-foreground" />
      <input
        id="search"
        type="search"
        value={value}
        placeholder="What are you looking for?"
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          clearTimeout(t.current);
          t.current = window.setTimeout(() => setFilter("query", v.trim()), 230);
        }}
        onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.blur(); }}
        className="h-full min-w-[60px] flex-1 border-0 bg-transparent text-lg outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:appearance-none"
      />
      <FilterChips />
    </div>
  );
}

export function TopBar() {
  const { open, isMobile } = useSidebar();
  return (
    <header className="flex items-center gap-2 px-4 pt-4 pb-2 md:pr-6 md:pl-5">
      {(!open || isMobile) && (
        <SidebarTrigger title="Show sidebar ([)" aria-label="Show sidebar" className="size-12 flex-none rounded-md border bg-background shadow-rest [&_svg]:size-5" />
      )}
      <SearchBox />
      <ViewControls />
    </header>
  );
}

// The one strip above the work: search (with the active filters in it), then the gallery's controls as words:
// Liked, Filter, Sort, and the layout. Nothing else sits between here and the pictures.
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FilterMenu } from "@/components/FilterMenu";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { copyText, kindFilterName, plural } from "@/lib/format";
import type { Size, Sort, View } from "@/lib/types";
import { cn } from "@/lib/utils";
import { shortsKeys, toggleAuto, useShorts } from "@/lib/shorts";
import { hint, type ShortcutId } from "@/lib/shortcuts";
import { boardPath, isBoardLike, reshuffle, setFilter, setSize, setSort, setView, toggleLiked, useMoody, type Filters } from "@/lib/store";
import { FullIcon, SquareIcon, StaggeredIcon } from "@/components/icons";
import { toast } from "sonner";

const VIEWS: { value: View; label: string; title: string; keys: ShortcutId; Icon: typeof StaggeredIcon }[] = [
  { value: "masonry", label: "Staggered", title: "Staggered", keys: "staggered", Icon: StaggeredIcon },
  { value: "square", label: "Square", title: "Square grid", keys: "square", Icon: SquareIcon },
  { value: "full", label: "Full", title: "Full pictures in even rows", keys: "full", Icon: FullIcon },
];
const SIZES: { value: Size; label: string }[] = [
  { value: "tiny", label: "Tiny" }, { value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" },
];
const SORTS: Record<"organize" | "board", [Sort, string][]> = {
  organize: [["new", "Newest"], ["old", "Oldest"], ["added", "Recently added"], ["random", "Shuffle"]],
  board: [["board", "Board order"], ["new", "Newest"], ["old", "Oldest"], ["random", "Shuffle"]],
};

/** Layout + size: three layout buttons, and a chevron for the menu with sizes. */
function ViewControls() {
  const view = useMoody((s) => s.view);
  const size = useMoody((s) => s.size);
  return (
    <div className="flex flex-none items-center">
      <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as View)} className="hidden md:flex">
        {VIEWS.map(({ value, title, keys, Icon }) => (
          <ToggleGroupItem
            key={value}
            value={value}
            {...hint(title, keys)}
            aria-label={title}
            className="size-7 min-w-7 px-0 text-faint hover:bg-transparent hover:text-ink data-[state=on]:bg-transparent data-[state=on]:text-ink"
          >
            <Icon />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" {...hint("Layout and size")} aria-label="Layout and size" className="w-5 data-[state=open]:text-ink max-md:w-auto">
            <span className="text-sm font-normal md:hidden">Layout</span><ChevronDown className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[180px]">
          <DropdownMenuLabel className="text-xs font-normal text-faint">Layout</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={view} onValueChange={(v) => setView(v as View)}>
            {VIEWS.map((v) => <DropdownMenuRadioItem key={v.value} value={v.value}>{v.label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs font-normal text-faint">Size</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={size} onValueChange={(v) => setSize(v as Size)}>
            {SIZES.map((s) => <DropdownMenuRadioItem key={s.value} value={s.value}>{s.label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function SortMenu() {
  const boardLike = useMoody((s) => isBoardLike(s.route));
  const sort = useMoody((s) => (boardLike ? s.bsort : s.sort));
  const options = SORTS[boardLike ? "board" : "organize"];
  return (
    <>
      {sort === "random" && <Button variant="word" size="word" onClick={reshuffle}>Shuffle again</Button>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="word" size="word" aria-label="Sort" {...hint("Sort")} className="gap-1 data-[state=open]:text-ink">
            {options.find(([v]) => v === sort)?.[1] || "Sort"}<ChevronDown className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[180px]">
          <DropdownMenuLabel className="text-xs font-normal text-faint">Sort</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as Sort)}>
            {options.map(([v, l]) => <DropdownMenuRadioItem key={v} value={v}>{l}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function GalleryControls() {
  const shared = useMoody((s) => s.route.name === "selection");
  const total = useMoody((s) => s.total);
  const likedOnly = useMoody((s) => s.likedOnly);
  return (
    <div className="flex flex-none items-center gap-x-5 max-lg:w-full max-lg:overflow-x-auto max-lg:pb-2 max-lg:[scrollbar-width:none]">
      <span className="flex-none text-xs text-faint tabular-nums max-lg:mr-auto">{plural(total, "item")}</span>
      {shared && (
        <Button variant="word" size="word" onClick={() => copyText(location.origin + location.pathname).then(() => toast("Link copied"))}>Copy link</Button>
      )}
      <Button variant="word" size="word" aria-pressed={likedOnly} {...hint(likedOnly ? "Show everything" : "Show only liked", "liked")} onClick={toggleLiked}>Liked</Button>
      <FilterMenu />
      <SortMenu />
      <ViewControls />
    </div>
  );
}

function FilterChips() {
  const f = useMoody((s) => s.f);
  const chips: [keyof Filters, string][] = [];
  if (f.kind) chips.push(["kind", kindFilterName(f.kind)]);
  if (f.project) chips.push(["project", f.project]);
  if (f.tag) chips.push(["tag", "#" + f.tag]);
  return (
    <span className="flex flex-nowrap gap-1 overflow-hidden">
      {chips.map(([k, label]) => (
        <Badge key={k} variant="soft" className="pr-0.5">
          {label}
          <button type="button" aria-label={`Remove filter ${label}`} onClick={() => setFilter(k, null as never)} className="grid size-5 place-items-center text-muted-foreground hover:text-ink">
            <X className="size-3 [stroke-width:2]" />
          </button>
        </Badge>
      ))}
    </span>
  );
}

function SearchBox() {
  const query = useMoody((s) => s.f.query);
  // The placeholder says where you are, so the page needs no title of its own.
  const place = useMoody((s) => (s.route.name === "board" && s.board ? boardPath(s.board) : s.route.name === "selection" ? "this shared selection" : ""));
  const [value, setValue] = useState(query);
  const t = useRef<number>(0);
  useEffect(() => setValue(query), [query]);
  return (
    <div className="flex h-14 min-w-0 flex-1 items-center gap-3">
      <Search className="size-4 flex-none text-faint" />
      <input
        id="search"
        type="search"
        aria-label="Search"
        value={value}
        placeholder={place ? `Search ${place}` : "What are you looking for?"}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          clearTimeout(t.current);
          t.current = window.setTimeout(() => setFilter("query", v.trim()), 230);
        }}
        onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.blur(); }}
        className="peer h-full min-w-[60px] flex-1 truncate border-0 bg-transparent text-md text-ink outline-none placeholder:text-muted-foreground focus-visible:outline-none [&::-webkit-search-cancel-button]:appearance-none"
      />
      {/* The key that brings you here, while the field is empty and idle. */}
      {!value && <kbd aria-hidden className="flex-none peer-focus:hidden max-md:hidden">/</kbd>}
      <FilterChips />
    </div>
  );
}

function ShortsControls() {
  const { waiting, auto } = useShorts();
  return (
    <div className="ml-auto flex items-center gap-x-5">
      <span className="text-xs text-faint tabular-nums">{plural(waiting, "clip")}</span>
      <Button variant="word" size="word" aria-pressed={auto} {...hint(auto ? "Stay and loop" : "Move on when a clip ends", "shortAuto")} onClick={toggleAuto}>Auto</Button>
      <div className="flex max-md:hidden">
        <Button variant="ghost" size="icon-sm" {...hint("Previous", "shortPrev")} aria-label="Previous" onClick={() => shortsKeys.current?.prev()}><ChevronUp /></Button>
        <Button variant="ghost" size="icon-sm" {...hint("Next", "shortNext")} aria-label="Next" onClick={() => shortsKeys.current?.next()}><ChevronDown /></Button>
      </div>
    </div>
  );
}

export function TopBar() {
  const { open, isMobile } = useSidebar();
  const route = useMoody((s) => s.route.name);
  const arg = useMoody((s) => s.route.arg);
  if (route === "journal") {
    if (open && !isMobile) return null;
    return (
      <header className="flex h-14 flex-none items-center border-b px-4 md:px-6">
        <SidebarTrigger {...hint("Show sidebar", "sidebar")} aria-label="Show sidebar" className="-ml-1.5 flex-none" />
      </header>
    );
  }
  if (route === "shorts") {
    return (
      <header className="flex h-14 flex-none items-center gap-5 border-b px-4 max-md:h-12 md:px-6">
        {(!open || isMobile) && <SidebarTrigger {...hint("Show sidebar", "sidebar")} aria-label="Show sidebar" className="-ml-1.5 flex-none" />}
        {([["", "Shorts"], ["analytics", "Analytics"]] as const).map(([page, label]) => (
          <a key={label} href={"#shorts" + (page && "/" + page)} aria-current={(arg || "") === page ? "page" : undefined}
            className={cn("text-sm transition-colors", (arg || "") === page ? "font-medium text-ink" : "text-muted-foreground hover:text-ink")}>{label}</a>
        ))}
        {!arg && <ShortsControls />}
      </header>
    );
  }
  const gallery = route !== "boards";
  return (
    <header className="flex flex-none flex-wrap items-center gap-x-4 border-b px-4 md:px-6 lg:flex-nowrap lg:gap-x-6">
      {(!open || isMobile) && (
        <SidebarTrigger {...hint("Show sidebar", "sidebar")} aria-label="Show sidebar" className="-ml-1.5 flex-none" />
      )}
      <SearchBox />
      {gallery && <GalleryControls />}
    </header>
  );
}

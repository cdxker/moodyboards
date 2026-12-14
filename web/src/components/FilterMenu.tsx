// Filter, in the top strip: opens a floating panel to narrow by kind, project and tag. The panel stays open while you
// choose. Its three columns are one kind of list: a name, how many, and a check on the one that is on.
// On a board or shared selection the lists hold only what is there (see viewFacets). In Organize they cover the library.
// A small count shows on the button only while filters are on.
import { useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { KIND_FILTERS } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { clearFilters, isBoardLike, setFilter, useMoody, viewFacets } from "@/lib/store";

type Find = { value: string; set: (v: string) => void; label: string };

/** A column: its name, a field to search it when it is long, then its list. Every list starts on the same line. */
function Column({ title, find, children }: { title: string; find?: Find; children: React.ReactNode }) {
  return (
    <div className="min-w-0 border-t border-foreground/10 p-2 first:border-t-0 md:border-t-0 md:border-l md:first:border-l-0">
      <div className="mb-1 flex h-8 items-center gap-3 pl-2">
        <h4 className="text-xs font-normal text-muted-foreground">{title}</h4>
        {find && (
          <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-xs border border-transparent bg-background px-2 text-muted-foreground focus-within:border-line-strong">
            <Search className="size-3.5 flex-none" />
            <input type="search" value={find.value} onChange={(e) => find.set(e.target.value)} placeholder={find.label} aria-label={find.label}
              autoComplete="off" spellCheck={false}
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted-foreground focus-visible:outline-none [&::-webkit-search-cancel-button]:appearance-none" />
          </label>
        )}
      </div>
      {children}
    </div>
  );
}

/** More rows than a list shows at once: past this it scrolls, and gets a field to search it. */
const LONG = 8;

/** A list as tall as its rows, up to eight and a half: a long one scrolls inside the panel and cuts its last row short to
 *  show there is more. `rows` counts them before a search narrows them, so the panel holds still while you type. */
function List({ rows, empty, children }: { rows: number; empty: string; children: React.ReactNode[] }) {
  return (
    <ScrollArea type="auto" style={{ "--rows": Math.max(1, rows) } as React.CSSProperties}
      className="h-[min(272px,calc(var(--rows)*32px))] max-md:h-[min(176px,calc(var(--rows)*32px))] [&_[data-slot=scroll-area-thumb]]:bg-line-strong [&>[data-slot=scroll-area-viewport]>div]:!block">
      <div className={rows > LONG ? "pr-3" : "max-md:pr-3"}>
        {children.length ? children : <p className="px-2 py-1.5 text-sm text-muted-foreground">{empty}</p>}
      </div>
    </ScrollArea>
  );
}

/** One choice: a name, how many, and a check when it is on. The check has its own place, so the counts line up. */
function Row({ on, onClick, label, n }: { on: boolean; onClick: () => void; label: string; n: number }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className="flex h-8 w-full items-center gap-2 rounded-xs px-2 text-left text-sm text-foreground transition-colors hover:bg-foreground/5 aria-pressed:bg-foreground/10 aria-pressed:text-ink">
      <span className="truncate">{label}</span>
      <span className="ml-auto flex-none text-xs text-muted-foreground tabular-nums">{n.toLocaleString()}</span>
      <Check className={cn("size-3.5 flex-none", !on && "invisible")} />
    </button>
  );
}

export function FilterMenu() {
  const view = useMoody(useShallow((s) => ({
    route: s.route, boardData: s.boardData, historyItems: s.historyItems, selData: s.selData, facets: s.facets, f: s.f, likedOnly: s.likedOnly,
  })));
  const facets = useMemo(() => viewFacets(view), [view]);
  const f = view.f, here = isBoardLike(view.route);
  const [project, setProject] = useState("");
  const [tag, setTag] = useState("");
  const on = [f.kind, f.project, f.tag].filter(Boolean).length;
  const count = (value: string) => facets?.kinds.filter((k) => value.split(",").includes(k.kind)).reduce((n, k) => n + k.n, 0) || 0;
  const has = (name: string, q: string) => name.toLowerCase().includes(q.trim().toLowerCase());
  const projects = facets?.projects || [], tags = facets?.tags || [];
  // A short list has no search field, so nothing typed earlier may go on narrowing it.
  const findProject = projects.length > LONG ? project : "", findTag = tags.length > LONG ? tag.replace(/^#/, "") : "";
  return (
    <Popover onOpenChange={() => { setProject(""); setTag(""); }}>
      <PopoverTrigger asChild>
        <Button id="filter" variant="word" size="word" aria-label={on ? `Filter, ${on} on` : "Filter"} {...hint("Filter", "filter")} className="gap-1 data-[state=open]:text-ink">
          Filter
          {on > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-xs bg-ink px-1 text-[10px] leading-none font-medium text-background tabular-nums">{on}</span>}
          <ChevronDown className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={16}
        aria-label="Filters"
        // Focus the panel, not its first choice.
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
        // The same raised gray as the selection bar: it floats over the pictures instead of sinking into the page.
        className="max-h-(--radix-popover-content-available-height) w-[min(720px,calc(100vw-32px))] overflow-y-auto border-line-strong bg-surface-2 p-0 shadow-lg"
      >
        <div className="grid md:grid-cols-[4fr_5fr_5fr]">
          <Column title="Kind">
            <Row label="Everything" n={facets?.total || 0} on={!f.kind} onClick={() => setFilter("kind", null)} />
            {KIND_FILTERS.filter((k) => count(k.value) || f.kind === k.value).map((k) => (
              <Row key={k.value} label={k.label} n={count(k.value)} on={f.kind === k.value} onClick={() => setFilter("kind", f.kind === k.value ? null : k.value)} />
            ))}
          </Column>
          <Column title="Project" find={projects.length > LONG ? { value: project, set: setProject, label: "Find a project" } : undefined}>
            <List rows={projects.length} empty={findProject.trim() ? "No project called that." : "Nothing here has a project."}>
              {projects.filter((p) => has(p.project, findProject)).map((p) => (
                <Row key={p.project} label={p.project} n={p.n} on={f.project === p.project} onClick={() => setFilter("project", f.project === p.project ? null : p.project)} />
              ))}
            </List>
          </Column>
          <Column title="Tags" find={tags.length > LONG ? { value: tag, set: setTag, label: "Find a tag" } : undefined}>
            <List rows={tags.length} empty={findTag.trim() ? "No tag called that." : here ? "Nothing here has a tag." : "Tags you add show up here."}>
              {tags.filter((t) => has(t.tag, findTag)).map((t) => (
                <Row key={t.tag} label={"#" + t.tag} n={t.n} on={f.tag === t.tag} onClick={() => setFilter("tag", f.tag === t.tag ? null : t.tag)} />
              ))}
            </List>
          </Column>
        </div>
        {on > 0 && (
          <div className="sticky bottom-0 border-t border-foreground/10 bg-surface-2 px-4 py-1.5">
            <Button variant="ghost" size="sm" className="px-0" onClick={clearFilters}>Clear filters</Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

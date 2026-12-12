// Filter, in the top strip: opens a panel to narrow by kind, project and tag. The panel stays open while you choose.
// A small count shows on the button only while filters are on.
import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { KIND_FILTERS } from "@/lib/format";
import { clearFilters, setFilter, useMoody } from "@/lib/store";

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 border-t p-4 first:border-t-0 md:border-t-0 md:border-l md:first:border-l-0">
      <h4 className="mb-2 text-xs font-normal text-faint">{title}</h4>
      {children}
    </div>
  );
}

/** One choice: a name, how many, and a check when it is on. */
function Row({ on, onClick, label, n }: { on: boolean; onClick: () => void; label: string; n: number }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className="flex min-h-7 w-full items-center gap-2 text-left text-sm text-muted-foreground transition-colors hover:text-ink aria-pressed:text-ink">
      <span className="truncate">{label}</span>
      {on && <Check className="size-3.5 flex-none" />}
      <span className="ml-auto flex-none pr-1 text-xs text-faint tabular-nums">{n.toLocaleString()}</span>
    </button>
  );
}

export function FilterMenu() {
  const facets = useMoody((s) => s.facets);
  const f = useMoody((s) => s.f);
  const [q, setQ] = useState("");
  const on = [f.kind, f.project, f.tag].filter(Boolean).length;
  const count = (value: string) => facets?.kinds.filter((k) => value.split(",").includes(k.kind)).reduce((n, k) => n + k.n, 0) || 0;
  return (
    <Popover onOpenChange={() => setQ("")}>
      <PopoverTrigger asChild>
        <Button variant="word" size="word" aria-label={on ? `Filter, ${on} on` : "Filter"} className="gap-1 data-[state=open]:text-ink">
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
        className="max-h-(--radix-popover-content-available-height) w-[min(720px,calc(100vw-32px))] overflow-y-auto p-0"
      >
        <div className="grid md:grid-cols-[4fr_5fr_6fr]">
          <Column title="Kind">
            <Row label="Everything" n={facets?.total || 0} on={!f.kind} onClick={() => setFilter("kind", null)} />
            {KIND_FILTERS.filter((k) => count(k.value)).map((k) => (
              <Row key={k.value} label={k.label} n={count(k.value)} on={f.kind === k.value} onClick={() => setFilter("kind", f.kind === k.value ? null : k.value)} />
            ))}
          </Column>
          <Column title="Project">
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a project" aria-label="Find a project" className="mb-2 h-8 text-sm" />
            <div className="h-44 overflow-y-auto">
              {facets?.projects.filter((p) => p.project.toLowerCase().includes(q.toLowerCase())).map((p) => (
                <Row key={p.project} label={p.project} n={p.n} on={f.project === p.project} onClick={() => setFilter("project", f.project === p.project ? null : p.project)} />
              ))}
            </div>
          </Column>
          <Column title="Tags">
            <div className="flex max-h-54 flex-wrap gap-1 overflow-y-auto">
              {facets?.tags.length ? facets.tags.map((t) => (
                <button key={t.tag} type="button" aria-pressed={f.tag === t.tag} onClick={() => setFilter("tag", f.tag === t.tag ? null : t.tag)}
                  className="h-6 rounded-xs border px-2 text-xs text-muted-foreground transition-colors hover:border-line-strong hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-background">
                  #{t.tag}
                </button>
              )) : <span className="text-sm text-muted-foreground">Tags you add show up here.</span>}
            </div>
          </Column>
        </div>
        {on > 0 && (
          <div className="sticky bottom-0 border-t bg-popover px-4 py-1.5">
            <Button variant="ghost" size="sm" className="px-0" onClick={clearFilters}>Clear filters</Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

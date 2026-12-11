// Filter by kind, project and tag. Opened from Filter in the gallery bar.
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { KIND_ORDER, kindName } from "@/lib/format";
import type { Kind } from "@/lib/types";
import { setFilter, useMoody } from "@/lib/store";

const pill = "h-8 rounded-full bg-surface-2 px-3 text-sm font-medium text-muted-foreground hover:text-foreground data-[state=on]:bg-foreground data-[state=on]:text-background";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md bg-surface p-4">
      <h4 className="mb-3 text-md font-semibold">{title}</h4>
      {children}
    </div>
  );
}

export function FiltersPanel() {
  const open = useMoody((s) => s.filtersOpen);
  const facets = useMoody((s) => s.facets);
  const f = useMoody((s) => s.f);
  const [q, setQ] = useState("");
  if (!open || !facets) return null;
  const kinds = facets.kinds.map((x) => x.kind).sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  return (
    <section className="mx-4 mt-1 mb-2 grid max-h-[45svh] shrink-0 overflow-y-auto grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3 rounded-md border bg-background p-4 shadow-rest md:mr-6 md:ml-2">
      <Card title="Kind">
        <ToggleGroup type="single" value={f.kind || "all"} onValueChange={(v) => v && setFilter("kind", v === "all" ? null : (v as Kind))} className="flex-wrap justify-start gap-1">
          <ToggleGroupItem value="all" className={pill}>All</ToggleGroupItem>
          {kinds.map((k) => <ToggleGroupItem key={k} value={k} className={pill}>{kindName(k, 2)}</ToggleGroupItem>)}
        </ToggleGroup>
      </Card>
      <Card title="Project">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter projects" className="mb-2 h-8 rounded-full border-transparent bg-background text-sm" />
        <div className="flex max-h-40 flex-col overflow-y-auto">
          {facets.projects.filter((p) => p.project.toLowerCase().includes(q.toLowerCase())).map((p) => (
            <button
              key={p.project}
              type="button"
              onClick={() => setFilter("project", f.project === p.project ? null : p.project)}
              className={cn("flex h-8 items-center justify-between rounded-sm px-2 text-left text-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                f.project === p.project && "bg-brand-soft text-brand-text hover:bg-brand-soft hover:text-brand-text")}
            >
              {p.project}<span>{p.n}</span>
            </button>
          ))}
        </div>
      </Card>
      <Card title="Tags">
        <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
          {facets.tags.length ? facets.tags.map((t) => (
            <button key={t.tag} type="button" data-state={f.tag === t.tag ? "on" : "off"} onClick={() => setFilter("tag", f.tag === t.tag ? null : t.tag)} className={pill}>#{t.tag}</button>
          )) : <span className="text-sm text-muted-foreground">Tags you add show up here.</span>}
        </div>
      </Card>
    </section>
  );
}

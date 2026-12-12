// Filter by kind, project and tag: three ruled columns of words under the top strip. Opened from Filter there.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KIND_ORDER, kindName } from "@/lib/format";
import { setFilter, useMoody } from "@/lib/store";

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 border-t px-4 py-4 first:border-t-0 md:border-t-0 md:border-l md:px-6 md:first:border-l-0">
      <h4 className="mb-2 text-xs text-faint">{title}</h4>
      {children}
    </div>
  );
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <Button variant="word" size="word" aria-pressed={on} onClick={onClick}>{children}</Button>;
}

export function FiltersPanel() {
  const open = useMoody((s) => s.filtersOpen);
  const facets = useMoody((s) => s.facets);
  const f = useMoody((s) => s.f);
  const [q, setQ] = useState("");
  if (!open || !facets) return null;
  const kinds = facets.kinds.map((x) => x.kind).sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  return (
    <section aria-label="Filters" className="grid max-h-[45svh] shrink-0 overflow-y-auto border-b md:grid-cols-3">
      <Column title="Kind">
        <div className="flex flex-wrap gap-x-4">
          <Choice on={!f.kind} onClick={() => setFilter("kind", null)}>All</Choice>
          {kinds.map((k) => <Choice key={k} on={f.kind === k} onClick={() => setFilter("kind", k)}>{kindName(k, 2)}</Choice>)}
        </div>
      </Column>
      <Column title="Project">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a project" aria-label="Find a project" className="mb-2 h-8 text-sm" />
        <div className="flex max-h-40 flex-col overflow-y-auto">
          {facets.projects.filter((p) => p.project.toLowerCase().includes(q.toLowerCase())).map((p) => {
            const on = f.project === p.project;
            return (
              <button key={p.project} type="button" aria-pressed={on} onClick={() => setFilter("project", on ? null : p.project)}
                className="flex min-h-7 items-center justify-between gap-3 pr-2 text-left text-sm text-muted-foreground underline decoration-transparent decoration-1 underline-offset-[5px] transition-colors hover:text-ink aria-pressed:text-ink aria-pressed:decoration-current">
                <span className="truncate">{p.project}</span><span className="text-xs text-faint tabular-nums">{p.n}</span>
              </button>
            );
          })}
        </div>
      </Column>
      <Column title="Tags">
        <div className="flex max-h-48 flex-wrap gap-x-4 overflow-y-auto">
          {facets.tags.length ? facets.tags.map((t) => (
            <Choice key={t.tag} on={f.tag === t.tag} onClick={() => setFilter("tag", f.tag === t.tag ? null : t.tag)}>#{t.tag}</Choice>
          )) : <span className="text-sm text-muted-foreground">Tags you add show up here.</span>}
        </div>
      </Column>
    </section>
  );
}

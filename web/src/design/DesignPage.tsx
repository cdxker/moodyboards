// The MoodyBoards design system, live: tokens from src/index.css and the components the app is built from,
// shown in light and dark side by side. Served at /design.html (and #design in the app); design-site.sh
// publishes it to https://moodyboards-design.pages.dev with a few baked thumbnails.
import { useEffect, useState } from "react";
import {
  Check, ChevronDown, Download, ExternalLink, Heart, Keyboard, Layers, LayoutGrid, Link2, MessageSquare, Moon, Music, Plus,
  RefreshCw, Search, Shuffle, SlidersHorizontal, Sun, ThumbsDown, X, PanelLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { FullIcon, SquareIcon, StaggeredIcon } from "@/components/icons";
import { SoundArt } from "@/components/media";

type Sample = { id: string; title: string | null };

async function getJSON<T>(...urls: string[]): Promise<T | null> {
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (r.ok && (r.headers.get("content-type") || "").includes("json")) return (await r.json()) as T;
    } catch { /* try the next one */ }
  }
  return null;
}

const RULES = [
  "Every control on a picture is the same 32px round chip with an 18px icon, 10px in from the edge. Select sits top left, the heart top right.",
  "Icons are Lucide, in three sizes (16, 20, 24) with one 1.75 stroke. The three layout icons are drawn on the same grid.",
  "Controls share three heights: h-8 small, h-10 regular, h-12 for the search bar. Buttons, selects, fields and icon buttons line up.",
  "One brand colour, for selection, the primary action, where you are, and a liked heart. Nothing else is coloured.",
  "Type is DM Sans in six sizes and three weights. Poems keep Newsreader on paper.",
  "Components are shadcn/ui, restyled only through the tokens in src/index.css. Never a one-off colour, size or radius in a component.",
];

const SWATCHES: [string, string, string][] = [
  ["--bg", "Ground", "background, card, popover"],
  ["--surface-1", "Surface 1", "secondary, muted, accent"],
  ["--surface-2", "Surface 2", "surface-2"],
  ["--line", "Line", "border, input"],
  ["--text", "Text", "foreground"],
  ["--text-2", "Text 2", "muted-foreground"],
  ["--text-3", "Text 3", "faint"],
  ["--brand", "Brand", "primary, ring"],
  ["--brand-soft", "Brand soft", "brand-soft"],
  ["--brand-text", "Brand text", "brand-text"],
  ["--danger", "Danger", "destructive"],
  ["--paper", "Paper", "paper"],
];
const TYPE: [string, string, string, string][] = [
  ["text-2xl font-medium", "28 Page", "Out of This Skin", "text-2xl"],
  ["text-xl font-medium", "20 Section", "Save to board", "text-xl"],
  ["text-lg", "16 Input", "What are you looking for?", "text-lg"],
  ["text-md", "14 Body", "3,614 items in your library", "text-md"],
  ["text-sm", "13 Small", "out-of-this-skin, 2 days ago", "text-sm"],
  ["text-xs font-medium", "12 Label", "Clip", "text-xs"],
];
const ICONS = { Heart, ThumbsDown, Check, ChevronDown, Plus, X, ExternalLink, Download, MessageSquare, Layers, LayoutGrid, Music, SlidersHorizontal, Shuffle, Search, PanelLeft, RefreshCw, Sun, Moon, Keyboard, Link2, Staggered: StaggeredIcon, Square: SquareIcon, Full: FullIcon };

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="border-t py-6 first:border-t-0">
      <h3 className="mb-1 text-xl font-medium tracking-tight">{title}</h3>
      {note && <p className="mb-4 max-w-[64ch] text-muted-foreground">{note}</p>}
      {children}
    </section>
  );
}
const Row = ({ label, children }: { label?: string; children: React.ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
    {label && <small className="w-full text-xs text-faint">{label}</small>}
    {children}
  </div>
);

const chip = "grid size-8 place-items-center rounded-full bg-media-chip text-on-media backdrop-blur-sm";

function DemoTile({ s, selected, liked, kind }: { s?: Sample; selected?: boolean; liked?: boolean; kind?: string }) {
  return (
    <div className={cn("relative aspect-[4/5] overflow-hidden rounded-md bg-surface", selected && "outline-3 -outline-offset-3 outline-brand")}>
      {s ? <img src={`/thumb/${s.id}`} alt="" className="block size-full object-cover" /> : <SoundArt />}
      <span className={cn(chip, "absolute top-2.5 left-2.5", selected && "bg-brand")}>
        {selected ? <Check className="size-[18px] [stroke-width:2.25]" /> : <span className="size-[18px] rounded-full border-2 border-on-media" />}
      </span>
      <span className={cn(chip, "absolute top-2.5 right-2.5", liked && "bg-on-media text-brand")}><Heart className={cn("size-[18px]", liked && "fill-current")} /></span>
      <div className="absolute inset-x-0 bottom-0 flex items-baseline gap-2 bg-linear-to-t from-black/60 to-transparent px-3 pt-8 pb-3 text-sm font-medium text-on-media">
        <span className="min-w-0 flex-1 truncate">{s?.title || "Untitled"}</span>
        {kind && <em className="text-xs not-italic opacity-75">{kind}</em>}
      </div>
    </div>
  );
}

function Column({ theme, pics }: { theme: "light" | "dark"; pics: Sample[] }) {
  const pic = (i: number) => pics[i % Math.max(1, pics.length)];
  const [view, setView] = useState("masonry");
  return (
    <div data-theme={theme} className="min-w-0 bg-background px-6 pt-6 pb-8 text-foreground">
      <div className="mb-2 flex items-center gap-2 text-sm font-medium text-muted-foreground">
        {theme === "light" ? <Sun className="size-5" /> : <Moon className="size-5" />}{theme === "light" ? "Light" : "Dark"}
      </div>

      <Section title="Colour" note="Neutrals do the work. The brand colour marks only what you chose or where you are. Each swatch lists the shadcn names that point at it.">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2">
          {SWATCHES.map(([v, n, sh]) => (
            <div key={v} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-2">
              <i className="size-9 rounded-sm shadow-[inset_0_0_0_1px_var(--line)]" style={{ background: `var(${v})` }} />
              <p className="m-0 min-w-0"><b className="block text-sm font-medium">{n}</b><span className="block truncate text-xs text-muted-foreground">{sh}</span></p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type">
        <div className="grid gap-1">
          {TYPE.map(([cls, label, text, util]) => (
            <div key={label} className="grid grid-cols-[76px_minmax(0,1fr)] items-baseline gap-3">
              <small className="text-xs text-muted-foreground">{label}<br /><code className="text-faint">{util}</code></small>
              <p className={cn("m-0 truncate", cls)}>{text}</p>
            </div>
          ))}
          <div className="grid grid-cols-[76px_minmax(0,1fr)] items-baseline gap-3">
            <small className="text-xs text-muted-foreground">Poem</small>
            <p className="m-0 rounded-sm bg-paper px-4 py-3 font-serif text-lg leading-[1.55] text-ink">I keep the window open so the rain can find me</p>
          </div>
        </div>
      </Section>

      <Section title="Space, shape and depth" note="Tailwind's 4px grid. Radii from kbd to pill: rounded-xs 6, sm 10, md 14, lg 20, full. Two shadows: shadow-rest for bars, shadow-lift for popovers.">
        <div className="mb-5 flex flex-wrap items-end gap-4">
          {[1, 2, 3, 4, 5, 6, 8].map((n) => (
            <figure key={n} className="m-0 grid justify-items-center gap-1 text-xs text-muted-foreground"><div className="rounded-[2px] bg-brand" style={{ width: n * 4, height: n * 4 }} />{n * 4}</figure>
          ))}
        </div>
        <div className="mb-5 flex flex-wrap items-end gap-4">
          {[["rounded-xs", "6"], ["rounded-sm", "10"], ["rounded-md", "14"], ["rounded-lg", "20"], ["rounded-full", "pill"]].map(([c, l]) => (
            <figure key={c} className="m-0 grid justify-items-center gap-1 text-xs text-muted-foreground"><div className={cn("size-14 bg-surface-2", c)} />{l}</figure>
          ))}
        </div>
        <div className="flex flex-wrap gap-4">
          <figure className="m-0 grid justify-items-center gap-1 text-xs text-muted-foreground"><div className="h-14 w-24 rounded-md border bg-background shadow-rest" />Resting</figure>
          <figure className="m-0 grid justify-items-center gap-1 text-xs text-muted-foreground"><div className="h-14 w-24 rounded-md bg-background shadow-lift" />Lifted</figure>
        </div>
      </Section>

      <Section title="Icons" note="Lucide, one stroke. Size comes from the control around the icon.">
        <div className="mb-4 flex items-end gap-6">
          {[["size-4", "16 small"], ["size-5", "20 regular"], ["size-6", "24 large"]].map(([c, l]) => (
            <figure key={c} className="m-0 grid justify-items-center gap-1 text-xs text-muted-foreground"><Heart className={c} />{l}</figure>
          ))}
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2">
          {Object.entries(ICONS).map(([name, I]) => (
            <figure key={name} className="m-0 grid justify-items-center gap-2 rounded-sm bg-surface px-1 py-3 text-xs"><I className="size-5" /><figcaption className="text-muted-foreground">{name}</figcaption></figure>
          ))}
        </div>
      </Section>

      <Section title="Buttons" note="<Button>: pill shaped, bold label. Regular is 40px, small is 32px. Pressed (aria-pressed) reads as solid ink.">
        <Row label="variant: secondary (default), default, ghost, destructive, outline, link">
          <Button>Filter</Button><Button variant="default">Create board</Button><Button variant="ghost">Select all</Button>
          <Button variant="destructive">Delete</Button><Button variant="outline">Outline</Button><Button variant="link">Link</Button>
        </Row>
        <Row label="with an icon, pressed, small">
          <Button><Heart />Liked</Button><Button aria-pressed><Heart />Liked</Button>
          <Button size="sm"><Layers />Save to board</Button><Button size="sm" aria-pressed>Done</Button><Button disabled>Disabled</Button>
        </Row>
        <Row label="size: icon-sm, icon, icon-lg">
          <Button variant="ghost" size="icon-sm"><ExternalLink /></Button><Button variant="ghost" size="icon"><PanelLeft /></Button>
          <Button size="icon" className="bg-surface"><Heart /></Button><Button variant="ghost" size="icon-lg" className="rounded-md border bg-background shadow-rest"><PanelLeft /></Button>
        </Row>
      </Section>

      <Section title="Controls on a picture" note="One 32px chip on media: select top left, like top right, the title on a scrim along the bottom.">
        <div className="grid grid-cols-3 gap-3">
          <figure className="m-0 grid gap-2"><DemoTile s={pic(0)} /><figcaption className="text-xs text-muted-foreground">Resting (on hover)</figcaption></figure>
          <figure className="m-0 grid gap-2"><DemoTile s={pic(1)} selected /><figcaption className="text-xs text-muted-foreground">Selected</figcaption></figure>
          <figure className="m-0 grid gap-2"><DemoTile s={pic(2)} liked kind="Video" /><figcaption className="text-xs text-muted-foreground">Liked</figcaption></figure>
        </div>
      </Section>

      <Section title="Chips and labels" note="<Badge>: variant soft for filters and your own tags, muted for styles and board names.">
        <Row>
          <Badge variant="soft" size="md" className="pr-1">Images<span className="grid size-5 place-items-center rounded-full"><X className="size-3" /></span></Badge>
          <Badge variant="soft">#character-study</Badge><Badge variant="muted">y2k rock</Badge><Badge variant="muted" size="md">Storyboard</Badge>
          <Badge>Primary</Badge>
        </Row>
        <Row label="kbd"><kbd>L</kbd><kbd>D</kbd><kbd>U</kbd><kbd>Esc</kbd></Row>
      </Section>

      <Section title="Fields" note="<Input> and <Textarea>, on the surface colour; the search bar is 48px.">
        <div className="grid gap-3">
          <div className="flex h-12 items-center gap-2 rounded-md border bg-background pr-2 pl-4 shadow-rest">
            <Search className="size-5 text-muted-foreground" /><span className="flex-1 text-lg text-faint">What are you looking for?</span><Badge variant="soft" size="md">Videos</Badge>
          </div>
          <Input placeholder="Add a tag and press Enter" className="h-8 rounded-full border-transparent bg-surface text-sm" />
          <Textarea placeholder="Note to future you: why this one matters" className="min-h-18 rounded-sm border-transparent bg-surface" />
        </div>
      </Section>

      <Section title="Layout control" note="<ToggleGroup> for Staggered, Square and Full; the chevron opens a <DropdownMenu> with the same three and four sizes.">
        <div className="inline-flex h-12 items-center gap-0.5 rounded-md border bg-background px-1 shadow-rest">
          <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v)} className="gap-0.5">
            {[["masonry", StaggeredIcon], ["square", SquareIcon], ["full", FullIcon]].map(([v, I]) => {
              const Icon = I as typeof StaggeredIcon;
              return <ToggleGroupItem key={v as string} value={v as string} className="size-10 rounded-sm text-muted-foreground data-[state=on]:bg-transparent data-[state=on]:text-brand [&_svg]:size-5"><Icon /></ToggleGroupItem>;
            })}
          </ToggleGroup>
          <Button variant="ghost" size="icon" className="w-7 rounded-sm"><ChevronDown className="size-4" /></Button>
        </div>
      </Section>

      <Section title="Surfaces" note="Panels rest on the ground with a line and shadow-rest; popovers and dialogs lift with shadow-lift.">
        <div className="grid gap-3">
          <div className="flex items-center gap-2 rounded-md border bg-background py-2 pr-2 pl-4 shadow-rest">
            <b className="mr-auto font-semibold">3 selected</b><Button size="sm"><Heart />Like</Button><Button size="sm" aria-pressed>Done</Button>
          </div>
          <div className="w-[300px] rounded-lg bg-popover p-2 pt-4 shadow-lift">
            <div className="mb-3 text-center font-semibold">Save to board</div>
            {[0, 1].map((i) => (
              <div key={i} className="flex items-center gap-3 rounded-sm p-1 hover:bg-accent">
                <span className="size-12 overflow-hidden rounded-sm bg-surface-2">{pic(i + 3) && <img src={`/thumb/${pic(i + 3).id}`} alt="" className="size-full object-cover" />}</span>
                <span className="flex-1 font-medium">{i ? "Storyboard" : "Out of This Skin"}</span>
                {i ? <span className="pr-2 text-sm text-muted-foreground">Saved</span> : <Button size="sm" variant="default">Save</Button>}
              </div>
            ))}
          </div>
        </div>
      </Section>
    </div>
  );
}

export function DesignPage({ standalone = false }: { standalone?: boolean }) {
  const [pics, setPics] = useState<Sample[]>([]);
  useEffect(() => {
    getJSON<{ items: Sample[] }>("/api/items?kind=image&limit=9&sort=new", "/api/items.json").then((r) => setPics(r?.items || []));
  }, []);
  return (
    <div className="min-h-svh overflow-y-auto bg-background text-foreground">
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-4 border-b bg-background px-6 py-4">
        <h1 className="m-0 text-xl font-medium tracking-tight">MoodyBoards design system</h1>
        <a href={standalone ? import.meta.env.VITE_APP_URL || "/" : "#organize"} className="ml-auto text-sm text-muted-foreground hover:text-foreground">Open MoodyBoards</a>
      </header>
      <div className="grid gap-8 px-6 pt-8 pb-4 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-2xl font-medium tracking-tight">One gallery, one set of parts</h2>
          <p className="m-0 max-w-[60ch] text-lg text-muted-foreground">
            Organize and every board are the same gallery. The app is React with shadcn/ui components; the tokens in
            web/src/index.css are the only values they use, so what you see here is what ships.
          </p>
        </div>
        <ul className="m-0 grid list-none gap-2 p-0">
          {RULES.map((r) => <li key={r} className="grid grid-cols-[28px_minmax(0,1fr)] gap-2"><Check className="mt-0.5 size-5 text-brand" /><span>{r}</span></li>)}
        </ul>
      </div>
      <div className="grid lg:grid-cols-2">
        <Column theme="light" pics={pics} />
        <Column theme="dark" pics={pics} />
      </div>
    </div>
  );
}

// The Landing tab: MoodyBoards' front page. One statement, an index of the boards, then work from the library
// floating on the page. No header of its own, no calls to action beyond words.
import { useEffect, useRef, useState } from "react";
import { fileUrl, thumbUrl } from "@/lib/api";
import { ago, kindName } from "@/lib/format";
import type { Board, Item } from "@/lib/types";
import { get, type Library } from "./data";

/** What the page shows, in order. Hand-picked by id: the library also holds private writing, so a front page must
 *  never fill itself with "newest" or "random". "board" places the next top-level board. The second value replaces
 *  a title that is only an image prompt or a file name. */
const PLATES: [string, string?][] = [
  ["b453d7f9603b6f70", "Bird at the edge"],
  ["70ee983dcefe61be"],
  ["1e0fb3bd2ffae4cb", "Lionfish"],
  ["d6987a3c7bde57dd", "Diner booth"],
  ["board"],
  ["cbdff622977db3d3", "From the doorway"],
  ["8b6d918e91c5c8f1", "House of paper"],
  ["f49fd428193d6838", "Slow Down"],
  ["414d46ea070831da", "Before I Know"],
  ["c7e840951132daa1", "Moonlight, dragged"],
  ["798f05a39dd048ac"],
  ["073788451728266e", "To Go"],
  ["0b989edc71ef24b5", "Living room, storm"],
  ["489d4af7463054bb", "Heart Stack"],
  ["board"],
  ["12c5ae29f886c198", "Over the shoulder"],
  ["84c10329a8bc83cc"],
  ["638114492b4b7519", "One bare bulb"],
  ["2812ce781be51e88", "Welcome Back"],
  ["557db8a511b83c04", "Room with a typewriter"],
  ["f73a999b05b6cad5", "Last Pages"],
  ["35a5926258f00d84", "Still Up Here"],
  ["d89e24f6b69df46a", "Bedroom, night"],
  ["board"],
];

const KIND_LINE: [string, string][] = [["image", "images"], ["song,audio", "audio"], ["video", "videos"], ["poem", "poems"]];

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const toIndex = () => document.getElementById("landing-index")?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" });

/** A short film plays, muted, while the pointer is on it. */
function Film({ it, name }: { it: Item; name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  return (
    <video ref={ref} src={fileUrl(it.id)} poster={thumbUrl(it.id)} muted loop playsInline preload="none" aria-label={name}
      style={it.w && it.h ? { aspectRatio: `${it.w} / ${it.h}` } : undefined}
      onMouseEnter={() => { if (!calm()) ref.current?.play().catch(() => {}); }} onMouseLeave={() => ref.current?.pause()} />
  );
}

function Plate({ it, label, playing, onPlay }: { it: Item; label?: string; playing: boolean; onPlay: () => void }) {
  const name = label || it.title || "Untitled";
  const picture = <img src={thumbUrl(it.id)} alt={name} loading="lazy" decoding="async" width={it.w || undefined} height={it.h || undefined} />;
  return (
    <figure className="ds-plate">
      <div className="ds-plate-work">
        {it.kind === "poem" ? <div className="ds-plate-poem"><p>{(it.body || "").trim()}</p></div>
          : it.kind === "video" ? <Film it={it} name={name} /> : picture}
      </div>
      <figcaption className="ds-plate-cap">
        <span className="ds-plate-name">{name}</span>
        {it.audio ? <button type="button" className="ds-link !text-[12px] !p-0" aria-pressed={playing} aria-label={`${playing ? "Pause" : "Play"} ${name}`} onClick={onPlay}>{playing ? "Pause" : "Play"}</button>
          : it.kind === "song" && it.url ? <a className="ds-link !text-[12px] !p-0" href={it.url} target="_blank" rel="noreferrer" aria-label={`Listen to ${name}`}>Listen</a>
          : <span>{kindName(it.kind)}</span>}
      </figcaption>
    </figure>
  );
}

function BoardPlate({ b, href }: { b: Board; href: string }) {
  return (
    <a className="ds-plate" href={href}>
      <div className="ds-plate-work">
        <div className="ds-plate-board">
          <span className="ds-title">{b.name}</span>
          <span className="ds-meta">{b.total.toLocaleString()} blocks<br />{ago(b.updated_at)}</span>
        </div>
      </div>
      <div className="ds-plate-cap"><span className="ds-plate-name">{b.name}</span><span>Board</span></div>
    </a>
  );
}

export function Landing({ lib, appUrl }: { lib: Library; appUrl: string }) {
  const [items, setItems] = useState<Map<string, Item>>(new Map());
  const [kinds, setKinds] = useState<Map<string, number>>(new Map());
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all(PLATES.filter(([id]) => id !== "board").map(([id]) => get<Item>(`/api/items/${id}`)))
      .then((r) => { if (live) setItems(new Map(r.filter((x): x is Item => !!x).map((x) => [x.id, x]))); });
    get<{ kinds: { kind: string; n: number }[] }>("/api/facets").then((f) => { if (live && f) setKinds(new Map(f.kinds.map((k) => [k.kind, k.n]))); });
    return () => { live = false; audio.current?.pause(); };
  }, []);

  // One song at a time.
  const play = (id: string) => {
    audio.current?.pause();
    if (playing === id) { setPlaying(null); return; }
    const a = new Audio(`/audio/${id}`);
    a.onended = () => setPlaying(null);
    audio.current = a;
    setPlaying(id);
    a.play().catch(() => setPlaying((p) => (p === id ? null : p)));
  };

  const tops = lib.covers.map((c) => c.board);
  const names = new Map(lib.boards.map((b) => [b.id, b.name]));
  const boardHref = (id: string) => `${appUrl.startsWith("#") ? "" : appUrl}#board/${id}`;
  // Boards with something in them, spread through the page in their own order.
  const boardPlates = [...tops].sort((a, b) => b.total - a.total);
  let nextBoard = 0;

  return (
    <main className="ds-wrap ds-landing">
      <section className="ds-opening">
        <h1>A hundred pictures take a minute. Finding the one you meant takes all night.</h1>
        <div className="ds-opening-foot">
          <p>
            Generating is cheap now. The images, songs, clips and drafts pile up faster than anyone can look at them,
            and most of them are fine, which is the trouble. The work that’s left is choosing.
          </p>
          <p>
            MoodyBoards is for going through the pile. Keep the few that matter, put them side by side,
            and leave them there until you can see what you were after.
          </p>
          <div className="flex gap-6">
            <button type="button" className="ds-link !text-[15px]" aria-pressed="true" onClick={toIndex}>Look through the boards</button>
            <a className="ds-link !text-[15px]" href={appUrl}>Open the library</a>
          </div>
        </div>
      </section>

      <section id="landing-index" className="ds-directory" aria-label="Index of boards">
        <div className="ds-directory-head">
          <h2>Boards</h2>
          <span className="ds-num">
            {KIND_LINE.map(([k, word]) => [k.split(",").reduce((n, x) => n + (kinds.get(x) || 0), 0), word] as const).filter(([n]) => n).map(([n, word]) => `${n.toLocaleString()} ${word}`).join(", ")}
          </span>
        </div>
        {tops.map((b) => (
          <a key={b.id} href={boardHref(b.id)} className="ds-directory-row">
            <span className="ds-directory-name">{b.name}</span>
            <span className="ds-directory-in">{b.children.map((id) => names.get(id)).filter(Boolean).join(", ")}</span>
            <span className="ds-num">{b.total.toLocaleString()}</span>
            <span className="ds-num">{ago(b.updated_at)}</span>
          </a>
        ))}
        {!tops.length && <p className="ds-meta py-4">{lib.ready ? "No boards yet." : "Loading boards…"}</p>}
      </section>

      <section className="ds-plates" aria-label="From the library">
        {PLATES.map(([id, label], i) => {
          if (id === "board") {
            const b = boardPlates[nextBoard++];
            return b ? <BoardPlate key={`board-${i}`} b={b} href={boardHref(b.id)} /> : null;
          }
          const it = items.get(id);
          return it ? <Plate key={id} it={it} label={label} playing={playing === id} onPlay={() => play(id)} /> : null;
        })}
      </section>

      <footer className="ds-landing-foot">
        <span>MoodyBoards</span>
        <a className="ds-link" href={appUrl}>Open the library</a>
      </footer>
    </main>
  );
}

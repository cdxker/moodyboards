// Small pieces of media shared by tiles, board covers, the filmstrip and the board picker.
import { useState } from "react";
import { Music } from "lucide-react";
import { cn } from "@/lib/utils";
import { thumbUrl } from "@/lib/api";
import type { Item } from "@/lib/types";

/** Sound with no picture: a quiet gray field and a small note. */
export function SoundArt({ className, iconClassName }: { className?: string; iconClassName?: string }) {
  return (
    <div className={cn("grid size-full place-items-center bg-surface text-faint", className)}>
      <Music className={cn("size-[30%] max-h-6 max-w-6 [stroke-width:1.25]", iconClassName)} />
    </div>
  );
}

/** Square thumb for collages, strips and the filmstrip: poem text on paper, a note for bare sound, else the picture. */
export function MiniThumb({ item, chars = 120, textClassName }: { item: Item; chars?: number; textClassName?: string }) {
  const [broken, setBroken] = useState(false);
  if (item.kind === "poem" || item.kind === "email") {
    const text = item.kind === "poem" ? item.body || item.title || "" : item.title || item.body || "";
    return (
      <div className={cn(
        "size-full overflow-hidden p-2 text-left text-[10px] leading-[1.4] whitespace-pre-wrap",
        item.kind === "poem" ? "bg-surface font-serif text-foreground" : "bg-surface font-sans text-foreground",
        textClassName,
      )}>
        {text.slice(0, chars)}
      </div>
    );
  }
  if ((item.kind === "audio" && !item.thumb_url) || broken) return <SoundArt />;
  return <img loading="lazy" src={thumbUrl(item.id)} alt="" onError={() => setBroken(true)} className="block size-full object-cover" />;
}

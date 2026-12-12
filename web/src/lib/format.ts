import type { Item, Kind } from "./types";

const KIND: Record<Kind, string> = { song: "Clip", video: "Video", image: "Image", poem: "Poem", audio: "Audio", email: "Email" };
const KIND_PL: Record<Kind, string> = { song: "Clips", video: "Videos", image: "Images", poem: "Poems", audio: "Audio", email: "Emails" };
export const KIND_ORDER: Kind[] = ["song", "video", "image", "poem", "audio", "email"];

export const kindName = (k: string, n = 1) =>
  (n === 1 ? KIND : KIND_PL)[k as Kind] || k.charAt(0).toUpperCase() + k.slice(1);

/** Poems and emails are text: no picture to show. */
export const isTexty = (it: Pick<Item, "kind">) => it.kind === "poem" || it.kind === "email";
/** Sound with no cover art. */
export const isBareAudio = (it: Pick<Item, "kind" | "thumb_url">) => it.kind === "audio" && !it.thumb_url;

/** Has a picture of its own to show: covers and collages use these before anything else. */
export const hasPicture = (it: Pick<Item, "kind" | "thumb_url">) =>
  it.kind === "image" || it.kind === "video" || ((it.kind === "audio" || it.kind === "song") && !!it.thumb_url);

export function ago(ms: number) {
  const d = (Date.now() - ms) / 1000;
  if (d < 3600) return Math.max(1, Math.round(d / 60)) + "m";
  if (d < 86400) return Math.round(d / 3600) + "h";
  if (d < 86400 * 30) return Math.round(d / 86400) + "d";
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export async function copyText(t: string) {
  try {
    await navigator.clipboard.writeText(t);
  } catch {
    const ta = Object.assign(document.createElement("textarea"), { value: t });
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

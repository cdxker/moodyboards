import type { Item, Kind } from "./types";

const KIND: Record<Kind, string> = { song: "Audio", video: "Video", image: "Image", poem: "Poem", audio: "Audio", email: "Email" };
const KIND_PL: Record<Kind, string> = { song: "Audio", video: "Videos", image: "Images", poem: "Poems", audio: "Audio", email: "Emails" };
/** The kinds you can filter by. Songs and recordings are stored apart but are one thing to look for: Audio.
 *  A filter's value is what the API takes: one kind, or several with commas. */
export const KIND_FILTERS: { value: string; label: string }[] = [
  { value: "song,audio", label: "Audio" }, { value: "video", label: "Videos" }, { value: "image", label: "Images" },
  { value: "poem", label: "Poems" }, { value: "email", label: "Emails" },
];
export const kindFilterName = (value: string) => KIND_FILTERS.find((k) => k.value === value)?.label || kindName(value, 2);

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

export function playbackClock(t: number, precise = false) {
  const millis = Math.round(t * 1000);
  const m = Math.floor(millis / 60000);
  const hours = m >= 60 ? Math.floor(m / 60) + ":" : "";
  const minutes = String(m % 60).padStart(hours ? 2 : 1, "0");
  const seconds = String(Math.floor(millis / 1000) % 60).padStart(2, "0");
  const fraction = precise && millis % 1000 ? "." + String(millis % 1000).padStart(3, "0").replace(/0+$/, "") : "";
  return hours + minutes + ":" + seconds + fraction;
}

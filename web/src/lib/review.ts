// The board review's shapes (review.mjs + audio-review.mjs) and its loaders: waveforms and comparisons are kept per
// file for the page's life, as published versions never change.
import { api } from "./api";
import type { Item } from "./types";

export type Version = Pick<Item, "id" | "kind"> & {
  version: number;
  time: number;
  stage: string;
  take: number;
  title?: string | null;
  changes?: string | null;
};
/** A review note an agent posted over MCP. Never one of Denzell's comments. */
export type AgentNote = { id: string; version: number; at?: number; end?: number; text: string; agent: string; thread?: string; time: number; author: "agent" };
/** The later version that addresses a critique: decided by Denzell ("human"), or claimed by an agent. */
export type Link = { version: number; by: "human" | "agent"; agent?: string; time: number };
export type Approval = { version: number; take: number; stage: string; item: string; sha256: string; size: number; note?: string; time: number; by: "human"; intact: boolean };
export type Wave = { duration: number; peaks: number[]; window: number; levels: number[]; loudness: number };
export type Comparison = {
  a: string; b: string;
  source: "signal" | "estimate";
  durationA: number; durationB: number;
  /** dB to add to B to match A's level */
  gainDbB: number;
  changes: { start: number; end: number }[];
  signal: { available: boolean; error?: string };
};

export const label = (v: Pick<Version, "take" | "stage">) => "Take " + v.take + " · " + v.stage;

const waves = new Map<string, Promise<Wave>>();
export function loadWave(id: string) {
  if (!waves.has(id)) {
    const p = api<Wave>("/items/" + id + "/waveform");
    p.catch(() => waves.delete(id)); // a failure is retried on the next look
    waves.set(id, p);
  }
  return waves.get(id)!;
}
const comparisons = new Map<string, Promise<Comparison>>();
export function loadComparison(a: string, b: string) {
  const key = a + "|" + b;
  if (!comparisons.has(key)) {
    const p = api<Comparison>("/compare?a=" + encodeURIComponent(a) + "&b=" + encodeURIComponent(b));
    p.catch(() => comparisons.delete(key));
    comparisons.set(key, p);
  }
  return comparisons.get(key)!;
}

export function reviewAction<T>(board: string, body: Record<string, unknown>) {
  return api<T>("/boards/" + board + "/review", { method: "POST", body });
}

/** Element volumes that play A and B at the same level: the louder one is turned down, never anything up. */
export function matchedVolumes(gainDbB: number) {
  const down = (db: number) => Math.min(1, Math.max(0, 10 ** (-Math.abs(db) / 20)));
  return gainDbB >= 0 ? { a: down(gainDbB), b: 1 } : { a: 1, b: down(gainDbB) };
}
export const signed = (db: number) => (db > 0 ? "+" : db < 0 ? "−" : "±") + Math.abs(db).toFixed(1) + " dB";

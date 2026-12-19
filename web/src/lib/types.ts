// Shapes the Node server returns (server.mjs → db.mjs). Fields the UI never reads are left out.

export type Kind = "song" | "video" | "image" | "poem" | "audio" | "email";

export interface Item {
  id: string;
  kind: Kind;
  title: string | null;
  body?: string | null;
  url?: string | null;
  path?: string | null;
  audio?: string | null;
  thumb_url?: string | null;
  project?: string | null;
  thread?: string | null;
  tags: string[];
  /** 1 liked, -1 disliked, 0 neither */
  flag: number;
  seen?: number;
  note?: string | null;
  caption?: string | null;
  /** on a storyboard: the panel's short title, its act (first panel of an act only) and rough seconds; caption is its note */
  panel?: string | null;
  act?: string | null;
  seconds?: number | null;
  created_at: number;
  /** measured thumbnail size; 0 means there is no picture */
  w?: number | null;
  h?: number | null;
  /** ~16px blurred JPEG preview, as a data URI */
  lqip?: string | null;
  /** a video's length in seconds: null until the server has read it, 0 when there is none to read */
  duration?: number | null;
  meta?: { style?: string; [k: string]: unknown } | null;
  board_ids?: string[];
  /** on a project (deep board): the section this copy sits in, and every board it is on */
  section?: string;
  in_boards?: string[];
  /** set by the client: "section:id" on a project, else the id */
  key?: string;
}

/** GET /api/items/:id adds the boards the item is on. */
export interface ItemDetail extends Item {
  boards: { id: string; name: string }[];
}

export interface Board {
  id: string;
  name: string;
  description: string;
  parent_id: string | null;
  position: number;
  depth: number;
  /** names of the ancestors, top first */
  path: string[];
  /** ids of the sections, in order */
  children: string[];
  count: number;
  total: number;
  cover_id: string | null;
  updated_at: number;
  /** "storyboard": its items are panels in order, shown as one tile on its project and opened as a sheet */
  kind?: string;
}

/** What a storyboard adds to its board: rough length, the draft before it, and the frames that draft did not use. */
export interface StoryboardInfo {
  panels: number;
  seconds: number;
  prev: { id: string; name: string } | null;
  fresh: string[];
}

export interface BoardWithItems extends Board {
  items: Item[];
  storyboard?: StoryboardInfo | null;
}

/** A storyboard inside the open project, drawn as one tile. */
export interface Stack {
  board: Board;
  panels: Item[];
}

export interface Facets {
  kinds: { kind: Kind; n: number }[];
  projects: { project: string; n: number }[];
  tags: { tag: string; n: number }[];
  total: number;
}

export interface Selection {
  id: string;
  items: Item[];
}

export type View = "masonry" | "square" | "full";
export type Size = "tiny" | "small" | "medium" | "large";
export type Sort = "new" | "old" | "added" | "random" | "board";

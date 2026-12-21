// The URL identifies the gallery and, optionally, the viewer over it.
export type RouteName = "journal" | "shorts" | "organize" | "boards" | "board" | "selection" | "design";
export interface Route { name: RouteName; arg?: string; section?: string }
export interface Destination { page: Route; item?: string; version?: number }

export function readLocation({ pathname, hash }: Pick<Location, "pathname" | "hash">): Destination {
  const [head, arg, ...rest] = hash.slice(1).split("/");
  const selection = pathname.match(/^\/s\/([0-9a-f]+)/)?.[1];
  if (head === "board" && arg) {
    const section = rest[0] === "section" ? rest[1] : undefined;
    const [kind, id, suffix, version] = section ? rest.slice(2) : rest;
    const page: Route = { name: "board", arg, section };
    if (kind !== "item" || !id || !/^[\w-]+$/.test(id)) return { page };
    return { page, item: id, version: suffix === "version" && /^\d+$/.test(version) ? Number(version) : undefined };
  }
  if (!head || head === "item") {
    const page: Route = selection ? { name: "selection", arg: selection } : { name: head ? "organize" : "journal" };
    return { page, item: head === "item" ? arg : undefined };
  }
  if (head === "shorts" || head === "selection") return { page: { name: head, arg } };
  if (head === "boards" || head === "journal" || head === "design") return { page: { name: head } };
  return { page: { name: "organize" } }; // Includes old Explore, Timeline, Inbox and Picks links.
}

export function pageHref(page: Route) {
  if (page.name === "selection") return "/s/" + page.arg;
  if (page.name === "board") return "#board/" + page.arg + (page.section ? "/section/" + page.section : "");
  return "#" + page.name + (page.arg ? "/" + page.arg : "");
}

export function itemHref(page: Route, id: string, key?: string, version?: number) {
  if (page.name !== "board") return "#item/" + id;
  // The same item can appear in more than one section of a project.
  const section = key?.includes(":") ? key.split(":")[0] : page.section;
  const base = pageHref({ ...page, section: section === page.arg ? undefined : section });
  return base + "/item/" + id + (version == null ? "" : "/version/" + version);
}

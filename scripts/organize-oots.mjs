// One-off: gather the Out of This Skin boards into one project with sections (Dec 10 2026).
// Only creates boards, renames them and moves them. Never deletes a board or removes an item.
const API = "http://moody.localhost/api";
const call = async (path, method = "GET", body) => {
  const r = await fetch(API + path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.json();
};
const boards = await call("/boards");
const byName = (n) => { const b = boards.find((x) => x.name.trim() === n); if (!b) throw new Error("missing board: " + n); return b.id; };
const mk = async (name, description, parent) => (await call("/boards", "POST", { name, description, parent })).id;
const put = async (id, parent, name) => call("/boards/" + id, "PATCH", { parent, ...(name ? { name } : {}) });
const P = "Out of This Skin — ";

const root = await mk("Out of This Skin", "The Out of This Skin music video: Y2K rain rock, a desk-kit drummer and the Siren. Theme and mood, the two characters, the room, the storyboard, and production resources.", null);
await call("/boards/" + root, "PATCH", { parent: null, position: 0 });
await put(byName(P + "favorites"), root, "Favorites");
const theme = await mk("Theme", "The look and feel: moodboards, the two chosen moods, and the style directions.", root);
await put(byName(P + "Y2K rain moodboard"), theme, "Y2K rain moodboard");
await put(byName(P + "Mood A: Heavy Red"), theme, "Mood A: Heavy Red");
await put(byName(P + "Mood B: Wet Lens"), theme, "Mood B: Wet Lens");
await put(byName("Reds"), theme, "Reds");
const styles = await mk("Styles", "The five style directions tested Dec 10 2026.", theme);
for (const s of ["Red Exposure (long-exposure motion trails)", "Silver and Two Colors (frozen B&W instant)", "Inked Room (graphic novel, two hands)", "Pencil Ghost (photographed man, hand-drawn woman)", "Wet Lens (Y2K 35mm rain bedroom)"])
  await put(byName(P + "style: " + s), styles, s);
const chars = await mk("Characters", "Character studies for the drummer (him) and the Siren (her).", root);
await put(byName(P + "character studies 01"), chars, "Both: character studies 01");
const drummer = await mk("Drummer", "Him: face, hair and clothing.", chars);
await put(byName(P + "drummer studies 03 (suit worn wrong)"), drummer, "Drummer studies 03 (suit worn wrong, hair)");
const siren = await mk("Siren", "Her: face, hair and clothing.", chars);
await put(byName(P + "Siren studies 02 (punk, gothic, boots and chains)"), siren, "Siren studies 02 (punk, gothic, boots and chains)");
await mk("Room", "Room setup: the bedroom, the desk kit, the window and the rain. Layout and set dressing.", root);
await mk("Storyboard", "Storyboard frames and framing, shot by shot.", root);
await mk("Resources", "Production resources: 3D renders of scenes for higher quality, video quality tests, anything else.", root);
const after = await call("/boards");
for (const b of after) console.log("  ".repeat(b.depth) + b.name, `(${b.count} direct, ${b.total} total)`);

// MoodyBoards icons. One 24px grid, one stroke (set in CSS from --icon-stroke), sized only by the control around them.
// app.js and design.html both import this, so an icon looks the same everywhere.
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  heart: svg(`<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>`),
  down: svg(`<path d="M9.5 14.5v4.2a2 2 0 0 0 2 2l.6-.1 3.4-6.1V4.5H7.4a1.8 1.8 0 0 0-1.8 1.5l-1.1 6.2a1.8 1.8 0 0 0 1.8 2.3zM15.5 4.5h3v10h-3"/>`),
  check: svg(`<path d="m6 12.5 4 4 8-9"/>`),
  caret: svg(`<path d="m7 10 5 5 5-5"/>`),
  plus: svg(`<path d="M12 5v14M5 12h14"/>`),
  x: svg(`<path d="M6 6l12 12M18 6 6 18"/>`),
  ext: svg(`<path d="M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H10"/>`),
  dl: svg(`<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14"/>`),
  thread: svg(`<path d="M5 5.5h14v10H9l-4 3.5z"/>`),
  board: svg(`<rect x="7.5" y="3.5" width="13" height="15" rx="2"/><path d="M4.5 7v11.5a2 2 0 0 0 2 2H16"/>`),
  grid: svg(`<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 3.5v17M14.5 3.5v17"/>`),
  note: svg(`<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>`),
  filter: svg(`<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>`),
  shuffle: svg(`<path d="M4 7h3.5c4.5 0 4.5 10 9 10H20M4 17h3.5c1.7 0 2.7-1.4 3.5-3M14.5 8.5c.7-.9 1.4-1.5 2-1.5H20M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5"/>`),
  search: svg(`<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>`),
  sidebar: svg(`<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>`),
  size: svg(`<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>`),
  rescan: svg(`<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4.5V11h-6.5"/>`),
  sun: svg(`<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>`),
  keys: svg(`<rect x="2.5" y="6.5" width="19" height="11" rx="2"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10"/>`),
};

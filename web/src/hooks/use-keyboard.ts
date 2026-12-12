// Keyboard shortcuts for the gallery and the detail view. "[" (sidebar) is handled by the shadcn SidebarProvider.
import { useEffect } from "react";
import {
  clearSel, closeDetail, isBoardLike, moveFocus, openDetail, openPicker, patch, quickSave, selectAll, stepDetail, targetIds, toggleSel, useMoody, idOf,
} from "@/lib/store";

export function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useMoody.getState();
      const el = e.target as HTMLElement | null;
      if (document.querySelector("[data-slot=dialog-content]") || el?.closest?.("video,audio,input,textarea,select,[contenteditable=true]")) return;
      // Open menus, popovers and dialogs own their keys.
      if (s.picker || s.dialog || s.keysOpen || document.querySelector("[data-radix-popper-content-wrapper], [role=menu]")) return;
      const inGallery = s.route.name === "organize" || isBoardLike(s.route);
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if (e.key === "a" && inGallery && !s.detail) { e.preventDefault(); selectAll(); }
        return;
      }
      const k = e.key, lower = k.toLowerCase(), ids = targetIds();
      if ((k === "Enter" || k === " ") && el?.closest("button,a")) return;
      if (k === "/") { e.preventDefault(); return document.getElementById("search")?.focus(); }
      if (k === "?") return useMoody.setState({ keysOpen: true });
      if (!inGallery && !s.detail) return;
      if (lower === "x" && !s.detail && s.focus) return toggleSel(s.focus);
      if (lower === "l" || lower === "p") return void patch(ids, { flag: 1 });
      if (lower === "d") return void patch(ids, { flag: -1 });
      if (lower === "u") return void patch(ids, { flag: 0 });
      if (lower === "b") { if (ids.length) quickSave(ids); return; }
      if (lower === "s") { if (ids.length) { e.preventDefault(); openPicker(null, ids); } return; }
      if (s.detail) {
        if (k === "ArrowRight" || k === "ArrowDown" || k === "j") { e.preventDefault(); return stepDetail(1); }
        if (k === "ArrowLeft" || k === "ArrowUp" || k === "k") { e.preventDefault(); return stepDetail(-1); }
        if (k === "Escape" || lower === "g") return closeDetail();
        return;
      }
      if (k === "ArrowRight" || k === "ArrowDown") { e.preventDefault(); return moveFocus(1); }
      if (k === "ArrowLeft" || k === "ArrowUp") { e.preventDefault(); return moveFocus(-1); }
      if ((k === "Enter" || k === " " || lower === "e") && s.focus) { e.preventDefault(); return void openDetail(idOf(s.focus), s.focus); }
      if (k === "Escape") {
        if (s.sel.size) return clearSel();
        useMoody.setState({ filtersOpen: false });
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}

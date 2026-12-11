// The app's dialogs: name a new board or section, confirm a delete (in place of prompt() and confirm()),
// and the keyboard shortcuts.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { closeDialog, useMoody } from "@/lib/store";

function NameDialog() {
  const d = useMoody((s) => s.dialog);
  const [value, setValue] = useState("");
  const open = d?.kind === "name";
  useEffect(() => { if (d?.kind === "name") setValue(d.initial); }, [d]);
  const finish = (v: string | null) => { if (d?.kind === "name") d.resolve(v); closeDialog(); };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) finish(null); }}>
      <DialogContent className="rounded-lg sm:max-w-[420px]">
        <form onSubmit={(e) => { e.preventDefault(); if (value.trim()) finish(value.trim()); }} className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-medium">{open ? d.title : ""}</DialogTitle>
            {open && d.description && <DialogDescription>{d.description}</DialogDescription>}
          </DialogHeader>
          <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="Name" className="h-10 rounded-full bg-surface px-4" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => finish(null)}>Cancel</Button>
            <Button type="submit" variant="default" disabled={!value.trim()}>{open ? d.confirmLabel : "Create"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDialog() {
  const d = useMoody((s) => s.dialog);
  const open = d?.kind === "confirm";
  const finish = (ok: boolean) => { if (d?.kind === "confirm") d.resolve(ok); closeDialog(); };
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) finish(false); }}>
      <AlertDialogContent className="rounded-lg">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-xl font-medium">{open ? d.title : ""}</AlertDialogTitle>
          <AlertDialogDescription>{open ? d.description : ""}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => finish(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => finish(true)} className="bg-destructive text-white hover:bg-destructive/90">{open ? d.confirmLabel : "Delete"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const KEYS: [string[], string][] = [
  [["L", "D", "U"], "Like, dislike, clear"],
  [["["], "Show or hide the sidebar"],
  [["B"], "Save to the last board you used, again to remove"],
  [["S"], "Choose a board to save to"],
  [["←", "→"], "Move"],
  [["Enter", "Space"], "Open large"],
  [["Esc"], "Close"],
  [["/"], "Search"],
  [["X"], "Select or unselect"],
  [[], "Shift click circle: select a run"],
  [["Ctrl", "A"], "Select all"],
];

function ShortcutsDialog() {
  const open = useMoody((s) => s.keysOpen);
  return (
    <Dialog open={open} onOpenChange={(o) => useMoody.setState({ keysOpen: o })}>
      <DialogContent className="rounded-lg sm:max-w-[440px]">
        <DialogHeader><DialogTitle className="text-xl font-medium">Shortcuts</DialogTitle></DialogHeader>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          {KEYS.map(([keys, label]) => (
            <div key={label} className="contents">
              <dt className="flex gap-1 whitespace-nowrap">{keys.length ? keys.map((k) => <kbd key={k}>{k}</kbd>) : <span>Shift click</span>}</dt>
              <dd className="m-0 text-muted-foreground">{keys.length ? label : label.replace("Shift click circle: ", "")}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}

export function Dialogs() {
  return (
    <>
      <NameDialog />
      <ConfirmDialog />
      <ShortcutsDialog />
    </>
  );
}

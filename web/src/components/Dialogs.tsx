// The app's dialogs: name or describe a board or section, confirm a delete (in place of prompt() and confirm()),
// and the keyboard shortcuts.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  const many = d?.kind === "name" && d.multiline; // a description: several lines, and it may be emptied
  const ok = many || !!value.trim();
  const finish = (v: string | null) => { if (d?.kind === "name") d.resolve(v); closeDialog(); };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) finish(null); }}>
      <DialogContent className="sm:max-w-[420px]">
        <form onSubmit={(e) => { e.preventDefault(); if (ok) finish(value.trim()); }} className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="text-lg font-medium text-ink">{open ? d.title : ""}</DialogTitle>
            {open && d.description && <DialogDescription>{d.description}</DialogDescription>}
          </DialogHeader>
          {many
            ? <Textarea autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={d.placeholder} aria-label="Description" className="min-h-24" />
            : <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="Name" aria-label="Name" />}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => finish(null)}>Cancel</Button>
            <Button type="submit" variant="default" disabled={!ok}>{open ? d.confirmLabel : "Create"}</Button>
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
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg font-medium text-ink">{open ? d.title : ""}</AlertDialogTitle>
          <AlertDialogDescription>{open ? d.description : ""}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => finish(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => finish(true)}>{open ? d.confirmLabel : "Delete"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const KEYS: [string[], string][] = [
  [["L", "D", "U"], "Like, dislike, clear"],
  [["["], "Show or hide the sidebar"],
  [["T"], "Light or dark"],
  [["B"], "Save to the last board you used, again to remove"],
  [["S"], "Choose a board to save to"],
  [["←", "→"], "Move"],
  [["Enter", "Space"], "Open large"],
  [["Esc"], "Close"],
  [["/"], "Search"],
  [["X"], "Select or unselect"],
  [[], "Shift click square: select a run"],
  [["Ctrl", "A"], "Select all"],
];

function ShortcutsDialog() {
  const open = useMoody((s) => s.keysOpen);
  return (
    <Dialog open={open} onOpenChange={(o) => useMoody.setState({ keysOpen: o })}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader><DialogTitle className="text-lg font-medium text-ink">Shortcuts</DialogTitle></DialogHeader>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          {KEYS.map(([keys, label]) => (
            <div key={label} className="contents">
              <dt className="flex gap-1 whitespace-nowrap">{keys.length ? keys.map((k) => <kbd key={k}>{k}</kbd>) : <span>Shift click</span>}</dt>
              <dd className="m-0 text-muted-foreground">{keys.length ? label : label.replace("Shift click square: ", "")}</dd>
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

// The app's dialogs: name or describe a board or section, confirm a delete (in place of prompt() and confirm()),
// and the panel that lists the keyboard shortcuts.
import { Fragment, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Keys } from "@/components/Hints";
import { GROUPS, SHORTCUTS, steps, type Shortcut } from "@/lib/shortcuts";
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

/** Every shortcut, group by group, in a panel on the right. Type to find one. The list is lib/shortcuts.ts. */
function ShortcutsPanel() {
  const open = useMoody((s) => s.keysOpen);
  const [find, setFind] = useState("");
  useEffect(() => { if (open) setFind(""); }, [open]);
  const q = find.trim().toLowerCase();
  const said = (sc: Shortcut) => [sc.label, sc.keys, ...(sc.or || [])].flatMap((k) => steps(k).flat()).join(" ").toLowerCase();
  const groups = GROUPS.map((group) => ({ group, rows: Object.values(SHORTCUTS).filter((sc) => sc.group === group && said(sc).includes(q)) }))
    .filter((g) => g.rows.length);
  return (
    <Sheet open={open} onOpenChange={(o) => useMoody.setState({ keysOpen: o })}>
      {/* Opened on purpose and not often, so it may slide: quickly in, quicker out. */}
      <SheetContent className="gap-0 ease-moody! data-[state=closed]:duration-150! data-[state=open]:duration-200!">
        <SheetHeader className="h-14 flex-none justify-center border-b px-5 py-0">
          <SheetTitle className="text-lg font-medium text-ink">Keyboard shortcuts</SheetTitle>
          <SheetDescription className="sr-only">Every key the page listens for, by where it works.</SheetDescription>
        </SheetHeader>
        <label className="flex h-11 flex-none items-center gap-2.5 border-b px-5 text-faint">
          <Search className="size-4 flex-none" />
          <input type="search" autoFocus value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a shortcut" aria-label="Find a shortcut"
            autoComplete="off" spellCheck={false}
            className="h-full min-w-0 flex-1 bg-transparent text-md text-ink outline-none placeholder:text-muted-foreground focus-visible:outline-none [&::-webkit-search-cancel-button]:appearance-none" />
        </label>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
          {groups.map(({ group, rows }) => (
            <section key={group}>
              <h3 className="mt-5 mb-1 text-xs font-normal text-faint">{group}</h3>
              <ul className="m-0 list-none p-0">
                {rows.map((sc) => (
                  <li key={sc.label} className="flex min-h-8 items-center justify-between gap-4 py-1 text-sm">
                    <span>{sc.label}</span>
                    <span className="flex flex-none items-center gap-1.5 text-xs text-muted-foreground">
                      {[sc.keys, ...(sc.or || [])].map((k, i) => <Fragment key={k}>{i > 0 && "or"}<Keys keys={k} /></Fragment>)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!groups.length && <p className="mt-5 text-sm text-muted-foreground">No shortcut called that.</p>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function Dialogs() {
  return (
    <>
      <NameDialog />
      <ConfirmDialog />
      <ShortcutsPanel />
    </>
  );
}

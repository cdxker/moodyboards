// A comment written right on a tile: a small card that opens from the tile's speech bubble, so a remark on a
// piece of work does not need it opened large. The comment lands on the asset, wherever it is shown. It shares its
// unsent words with the large view's comment line.
import { useRef, type RefObject } from "react";
import { useDraft } from "../Comments";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { hint } from "@/lib/shortcuts";

type Props = { id: string; title: string; anchor: RefObject<HTMLButtonElement | null>; onClose: () => void };

export function TileComment({ id, title, anchor, onClose }: Props) {
  const { text, busy, error, write, post } = useDraft([id]);
  const away = useRef(false); // closed by a press somewhere else, which keeps the focus it took
  const submit = async () => {
    if (await post()) onClose();
  };
  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={anchor as RefObject<HTMLButtonElement>} />
      <PopoverContent
        role="dialog"
        aria-label={"Comment on " + title}
        side="top"
        align="end"
        sideOffset={10}
        collisionPadding={12}
        // It opens at once, with no fade: it is opened many times a day, often from the keyboard.
        className="w-80 max-w-[calc(100vw-24px)] rounded-xs border-line-strong p-0 data-[state=open]:animate-none"
        // The bubble closes its own card. Without this the press would close it and the click reopen it.
        onInteractOutside={(e) => {
          if (anchor.current?.contains(e.target as Node)) e.preventDefault();
          else away.current = true;
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!away.current) anchor.current?.focus({ preventScroll: true });
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea
            autoFocus
            rows={3}
            data-comment-box
            aria-label="Add a comment"
            placeholder="Add a comment…"
            className="block max-h-48 min-h-[84px] w-full resize-none bg-transparent px-3 pt-3 pb-1 text-sm leading-5 outline-none field-sizing-content placeholder:text-muted-foreground focus-visible:outline-none"
            maxLength={4000}
            value={text}
            readOnly={busy}
            onFocus={(e) => e.currentTarget.setSelectionRange(text.length, text.length)}
            onChange={(e) => write(e.target.value, undefined)}
            onKeyDown={(e) => {
              // Enter posts, as in the comment line. Shift+Enter starts a new line.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          {error && (
            <p role="alert" className="px-3 pb-1 text-xs">
              Couldn’t post. {error}
            </p>
          )}
          <div className="flex items-center justify-end gap-2 px-3 pt-1 pb-3">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => {
                write("", undefined);
                onClose();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="default" size="sm" disabled={busy || !text.trim()} {...hint(busy ? "Posting…" : "Post", "post", "top")}>
              Post
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

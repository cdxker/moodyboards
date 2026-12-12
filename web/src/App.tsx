// The page: sidebar, top bar, and one main area showing Organize, a board, a shared selection, or Moodboards.
// The detail view, board picker, dialogs and toasts float above it.
import { useEffect, useState } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { AppSidebar } from "@/components/AppSidebar";
import { Review } from "@/components/Review";
import { TopBar } from "@/components/TopBar";
import { FiltersPanel } from "@/components/FiltersPanel";
import { Gallery } from "@/components/gallery/Gallery";
import { BoardHeader } from "@/components/boards/BoardHeader";
import { BoardsPage } from "@/components/boards/BoardsPage";
import { DetailView } from "@/components/DetailView";
import { BoardPicker } from "@/components/BoardPicker";
import { Dialogs } from "@/components/Dialogs";
import { DesignPage } from "@/design/DesignPage";
import { useKeyboard } from "@/hooks/use-keyboard";
import { loadBoards, loadFacets, route as syncRoute, setMainEl, setSideOpen, useMoody } from "@/lib/store";

export function App() {
  const route = useMoody((s) => s.route.name);
  const board = useMoody(s => s.board);
  const sideOpen = useMoody((s) => s.sideOpen);
  const [main, setMain] = useState<HTMLElement | null>(null);
  useKeyboard();

  useEffect(() => {
    Promise.all([loadFacets(), loadBoards()]).then(syncRoute);
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);

  if (route === "design") return <DesignPage />;

  return (
    <SidebarProvider open={sideOpen} onOpenChange={setSideOpen} className="h-svh">
      <AppSidebar />
      <SidebarInset className="flex h-svh min-w-0 flex-col overflow-hidden">
        <TopBar />
        <FiltersPanel />
        <div
          id="main"
          ref={(el) => { setMain(el); setMainEl(el); }}
          className="min-h-0 flex-1 overflow-y-auto px-4 md:pr-6 md:pl-2"
        >
          {route === "boards" ? <BoardsPage /> : (
            <>
              {route === "board" && <BoardHeader />}
              {route === "board" && board && <Review key={board} board={board} />}
              <Gallery scrollRoot={main} />
            </>
          )}
        </div>
      </SidebarInset>
      <DetailView />
      <BoardPicker />
      <Dialogs />
      <Toaster
        position="bottom-center"
        toastOptions={{ classNames: { toast: "!w-auto !min-h-10 !rounded-full !border-0 !bg-foreground !px-5 !py-2 !text-background !shadow-lift left-1/2 -translate-x-1/2", title: "!text-md !font-medium" } }}
      />
    </SidebarProvider>
  );
}

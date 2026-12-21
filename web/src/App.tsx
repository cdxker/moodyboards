// The page: sidebar, top bar, and one main area showing Organize, a board, a shared selection, or Moodboards.
// The detail view, board picker, dialogs and toasts float above it.
import { useEffect, useState } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { AppSidebar } from "@/components/AppSidebar";
import { useVoiceOutbox } from "@/components/Voice";
import { loadCounts } from "@/components/Comments";
import { Review } from "@/components/Review";
import { Journal } from "@/components/Journal";
import { Shorts } from "@/components/shorts/Shorts";
import { ShortsAnalytics } from "@/components/shorts/ShortsAnalytics";
import { TopBar } from "@/components/TopBar";
import { Gallery, SelectionBar } from "@/components/gallery/Gallery";
import { BoardsPage } from "@/components/boards/BoardsPage";
import { DetailView } from "@/components/DetailView";
import { StoryboardSheet } from "@/components/storyboard/Storyboard";
import { BoardPicker } from "@/components/BoardPicker";
import { Dialogs } from "@/components/Dialogs";
import { Hints } from "@/components/Hints";
import { DesignPage } from "@/design/DesignPage";
import { useKeyboard } from "@/hooks/use-keyboard";
import { loadWaiting } from "@/lib/shorts";
import { currentBoard, isStoryboard, loadBoards, loadFacets, route as syncRoute, setMainEl, setSideOpen, useMoody } from "@/lib/store";

export function App() {
  const route = useMoody((s) => s.route.name);
  const feed = useMoody((s) => s.route.name === "shorts" && s.route.arg !== "analytics");
  const board = useMoody(currentBoard);
  // An open storyboard covers the page and draws its own panels, so the gallery under it stays empty.
  const sheet = useMoody(isStoryboard);
  const sideOpen = useMoody((s) => s.sideOpen);
  const [main, setMain] = useState<HTMLElement | null>(null);
  useKeyboard();
  useVoiceOutbox();

  useEffect(() => {
    Promise.all([loadFacets(), loadBoards()]).then(syncRoute);
    // How many comments each asset has, for the tiles. Read again when the window comes back, in case one was
    // written on another device.
    void loadCounts();
    window.addEventListener("focus", loadCounts);
    loadWaiting();
    window.addEventListener("focus", loadWaiting);
    const waiting = window.setInterval(loadWaiting, 60000);
    window.addEventListener("hashchange", syncRoute);
    return () => {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("focus", loadCounts);
      window.removeEventListener("focus", loadWaiting);
      window.clearInterval(waiting);
    };
  }, []);

  if (route === "design") return <DesignPage />;

  return (
    <SidebarProvider open={sideOpen} onOpenChange={setSideOpen} className="h-svh">
      <AppSidebar />
      <SidebarInset className="flex h-svh min-w-0 flex-col overflow-hidden">
        <TopBar />
        {feed ? <Shorts /> : <div
          id="main"
          ref={(el) => { setMain(el); setMainEl(el); }}
          className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 [scrollbar-gutter:stable] md:px-6 md:pt-6"
        >
          {route === "board" && board && <Review key={board} board={board} />}
          {route === "shorts" ? <ShortsAnalytics /> : route === "journal" ? <Journal /> : route === "boards" ? <BoardsPage /> : sheet ? null : <Gallery scrollRoot={main} />}
        </div>}
        {route !== "shorts" && route !== "journal" && route !== "boards" && !sheet && <SelectionBar />}
      </SidebarInset>
      <StoryboardSheet><SelectionBar /></StoryboardSheet>
      <DetailView />
      <BoardPicker />
      <Dialogs />
      <Hints />
      <Toaster
        position="bottom-center"
        offset={80}
        toastOptions={{ classNames: {
          toast: "!min-h-10 !rounded-xs !border-0 !bg-ink !px-4 !py-2 !font-sans !text-background !shadow-none",
          title: "!text-sm !font-normal",
          actionButton: "!rounded-none !bg-transparent !p-0 !text-sm !text-background !underline !underline-offset-4",
          closeButton: "!border-line-strong !bg-background !text-ink",
        } }}
      />
    </SidebarProvider>
  );
}

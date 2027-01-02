"use client";

import { usePageViewer } from "@/components/artwork-viewer/use-page-viewer";
import { useSplitOverlayOpen } from "@/hooks/use-split-overlay-open";
import { useViewerMayTakePart } from "@/lib/auth/use-viewer-may-take-part";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
} from "@auction/ui/components/bottom-sheet";
import { Dialog } from "@auction/ui/lax/dialog";
import { cn } from "@auction/ui/lib/utils";
import { usePathname, useRouter } from "next/navigation";
import { type MouseEvent, useCallback, useEffect, useMemo, useState } from "react";
import { emitQuickLookDeckNav } from "./lot-quick-look-analytics";
import { useLotQuickLook } from "./lot-quick-look-context";
import { LotQuickLookDeckNav } from "./lot-quick-look-deck-nav";
import { LotQuickLookViewer } from "./lot-quick-look-viewer";
import {
  quickLookMainAction,
  quickLookMainActionPending,
  withViewerParticipation,
} from "./quick-look-bid-action";
import { QuickLookBody, QuickLookMetaPanel } from "./quick-look-dialog-sections";
import {
  type DeckDirection,
  preloadQuickLookImage,
  quickLookBackLabel,
  resolveQuickLookImages,
} from "./quick-look-dialog-utils";
import { QuickLookFooter, QuickLookViewLotLink } from "./quick-look-footer";
import { quickLookFactsLine, quickLookPageView } from "./quick-look-view";
import { useLotQuickLookEnrichment } from "./use-lot-quick-look-enrichment";
import { useQuickLookHistory } from "./use-quick-look-history";
import { useQuickLookNow } from "./use-quick-look-now";

export function LotQuickLookDialog() {
  const { session, open, openQuickLook, closeQuickLook, setDeckIndex, returnFocusRef } =
    useLotQuickLook();
  const mayTakePart = useViewerMayTakePart();
  const router = useRouter();
  const pathname = usePathname();
  const [deckDirection, setDeckDirection] = useState<DeckDirection>(null);
  const [deckAnnounce, setDeckAnnounce] = useState("");
  const [imageIndex, setImageIndex] = useState(0);
  const viewer = usePageViewer(setImageIndex);
  const viewerOpen = viewer.viewerProps.open;
  const closeViewer = viewer.viewerProps.onOpenChange;

  const activeVm = session?.vm;
  const { displayVm, enriching, enrichmentAnnounce } = useLotQuickLookEnrichment({
    activeVm,
    deckSourceLabel: session?.options.deckSourceLabel,
  });

  useEffect(() => {
    if (activeVm?.id) setImageIndex(0);
  }, [activeVm?.id]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) {
        setDeckDirection(null);
        closeViewer(false);
        closeQuickLook();
      }
    },
    [closeQuickLook, closeViewer],
  );

  const { mobile, desktop } = useSplitOverlayOpen(open, handleOpenChange);
  const closeFromHistory = useCallback(() => handleOpenChange(false), [handleOpenChange]);
  const reopenLot = useCallback(
    (lotId: string) => {
      if (!session) return false;
      const deck = session.options.deck;
      const index = deck?.length ? deck.findIndex((lot) => lot.id === lotId) : -1;
      if (index < 0 && session.vm.id !== lotId) return false;
      const options = index < 0 ? session.options : { ...session.options, deckIndex: index };
      openQuickLook(session.vm, options, returnFocusRef);
      return true;
    },
    [session, openQuickLook, returnFocusRef],
  );
  const triggerGone = useCallback(() => {
    const trigger = returnFocusRef.current;
    return trigger != null && !trigger.isConnected;
  }, [returnFocusRef]);
  const releaseHistoryForNavigation = useQuickLookHistory({
    open,
    lotId: session?.vm.id,
    close: closeFromHistory,
    reopen: reopenLot,
    pathname,
    isStale: triggerGone,
  });

  const handleCtaNavigate = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      // A plain click navigates in place, replacing the quick look's history entry; a click that
      // opens a new tab leaves this page, so closing steps back over the entry as usual.
      const navigatesHere =
        event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
      if (navigatesHere) releaseHistoryForNavigation();
      closeViewer(false);
      closeQuickLook();
    },
    [closeQuickLook, closeViewer, releaseHistoryForNavigation],
  );

  /** Navigates from inside the quick look the way View lot does: close it and take its entry. */
  const navigateReplacing = useCallback(
    (href: string) => {
      releaseHistoryForNavigation();
      closeViewer(false);
      closeQuickLook();
      router.replace(href);
    },
    [closeQuickLook, closeViewer, releaseHistoryForNavigation, router],
  );

  /** Escape also closes the full-screen viewer, which sits on top of the dialog: it goes first. */
  const handleDesktopOpenChange = useCallback(
    (next: boolean) => {
      if (!next && viewerOpen) {
        closeViewer(false);
        return;
      }
      handleOpenChange(next);
    },
    [viewerOpen, closeViewer, handleOpenChange],
  );

  /** Where focus goes on closing when the control that opened the quick look is gone. */
  const returnFocusFallback = useCallback(() => returnFocusRef.current, [returnFocusRef]);

  const vm = displayVm ?? session?.vm;
  const deckIndex = session?.deckIndex ?? 0;
  const deckLength = session?.options.deck?.length ?? 0;
  const images = vm ? resolveQuickLookImages(vm) : [];
  const multiImage = images.length > 1;
  // The lot page's view of this lot (badge, time row, price facts), rebuilt when the lot changes
  // and when the shared clock passes its opening or closing, so the badge never freezes.
  const now = useQuickLookNow(vm);
  const nowMs = now.getTime();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `now` is read through `nowMs`.
  const view = useMemo(() => (vm ? quickLookPageView(vm, now) : null), [vm, nowMs]);

  const goDeckPrev = useCallback(() => {
    if (deckIndex <= 0) return;
    setDeckDirection("right");
    setDeckIndex(deckIndex - 1);
    emitQuickLookDeckNav(session?.vm.id ?? "", "prev");
  }, [deckIndex, setDeckIndex, session?.vm.id]);

  const goDeckNext = useCallback(() => {
    if (deckIndex >= deckLength - 1) return;
    setDeckDirection("left");
    setDeckIndex(deckIndex + 1);
    emitQuickLookDeckNav(session?.vm.id ?? "", "next");
  }, [deckIndex, deckLength, setDeckIndex, session?.vm.id]);

  useEffect(() => {
    if (!open || !vm) return;
    if (deckLength > 1) {
      setDeckAnnounce(`Lot ${deckIndex + 1} of ${deckLength}: ${vm.title}`);
    }
  }, [open, vm, deckIndex, deckLength]);

  useEffect(() => {
    const deck = session?.options.deck;
    if (!deck || deck.length <= 1) return;
    for (const offset of [-1, 1]) {
      const neighbor = deck[deckIndex + offset];
      if (!neighbor) continue;
      const src = neighbor.images?.[0] ?? neighbor.imageUrl;
      if (src) preloadQuickLookImage(src);
    }
  }, [deckIndex, session?.options.deck]);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (viewerOpen) return;

      const useDeck = e.shiftKey || !multiImage;
      if (useDeck && deckLength > 1) {
        e.preventDefault();
        if (e.key === "ArrowLeft") goDeckPrev();
        else goDeckNext();
        return;
      }

      if (multiImage) {
        e.preventDefault();
        setImageIndex((i) =>
          e.key === "ArrowLeft" ? Math.max(0, i - 1) : Math.min(images.length - 1, i + 1),
        );
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, viewerOpen, multiImage, deckLength, images.length, goDeckPrev, goDeckNext]);

  if (!open || !session || !vm) return null;

  const { options } = session;
  // The page's lifecycle for the lot, so a lot that is closing offers no Bid.
  const lifecycle = view?.lifecycle ?? null;
  // Whichever opener it came from, a viewer who may not bid (staff) is offered no action.
  const bidOptions = withViewerParticipation(options, mayTakePart);
  const mainAction = quickLookMainAction(vm, bidOptions, lifecycle);
  const mainActionPending = quickLookMainActionPending(vm, bidOptions, lifecycle, enriching);
  const contextLabel =
    options.deckSourceLabel ??
    (deckLength > 1 ? `Quick look · ${deckIndex + 1} of ${deckLength}` : "Quick look");
  // An empty subtitle says nothing: the read-aloud description then falls back to the title, as
  // the kit dialog's own does.
  const description = quickLookFactsLine(vm) ?? (vm.subtitle.trim() || vm.title);
  const contextId = "quick-look-context";
  const statusId = "quick-look-status";

  const quickLookBody = (
    <>
      <output className="sr-only" aria-live="polite">
        {enrichmentAnnounce}
      </output>
      <output className="sr-only" aria-live="polite">
        {deckAnnounce}
      </output>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <div className="shrink-0 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
          <QuickLookBody
            key={vm.id}
            vm={vm}
            enriching={enriching}
            deckDirection={deckDirection}
            imageIndex={imageIndex}
            onImageIndexChange={setImageIndex}
            onHeroClick={(hero, opener) => {
              if (images.length > 0) viewer.open(imageIndex, hero, opener);
            }}
            deckNav={
              deckLength > 1 ? (
                <LotQuickLookDeckNav
                  variant="hero-overlay"
                  deckIndex={deckIndex}
                  deckLength={deckLength}
                  onPrev={goDeckPrev}
                  onNext={goDeckNext}
                />
              ) : null
            }
          />
        </div>

        <QuickLookMetaPanel
          vm={vm}
          view={view}
          enriching={enriching}
          deckDirection={deckDirection}
          contextLabel={contextLabel}
          contextId={contextId}
          statusId={statusId}
          deckIndex={deckIndex}
          deckLength={deckLength}
          onClose={() => handleOpenChange(false)}
          backLabel={quickLookBackLabel(options)}
          headerAction={
            <QuickLookViewLotLink
              vm={vm}
              onCtaNavigate={handleCtaNavigate}
              hasMainAction={mainAction !== null || mainActionPending}
            />
          }
          onCtaNavigate={handleCtaNavigate}
          onDeckPrev={goDeckPrev}
          onDeckNext={goDeckNext}
        />
      </div>

      <LotQuickLookViewer vm={vm} images={images} viewer={viewer} />
    </>
  );

  const quickLookFooter = (
    <QuickLookFooter
      vm={vm}
      options={options}
      action={mainAction}
      mayTakePart={mayTakePart}
      onCtaNavigate={handleCtaNavigate}
      onSignInNavigate={navigateReplacing}
    />
  );

  return (
    <>
      <BottomSheet {...mobile}>
        <BottomSheetContent
          overlayClassName="md:hidden"
          footer={quickLookFooter}
          hideClose
          chromeClassName="bg-lax-surface/95 supports-[backdrop-filter]:bg-lax-surface/80"
          footerClassName="border-lax-line bg-lax-surface"
          className={cn(
            "flex max-h-[85dvh] flex-col gap-0 overflow-hidden border-lax-line bg-lax-surface p-0 md:hidden",
          )}
        >
          <BottomSheetTitle className="sr-only">{vm.title}</BottomSheetTitle>
          <BottomSheetDescription className="sr-only">{description}</BottomSheetDescription>
          {quickLookBody}
        </BottomSheetContent>
      </BottomSheet>

      <Dialog
        open={desktop.open ?? false}
        onOpenChange={handleDesktopOpenChange}
        title={vm.title}
        description={description}
        size="xl"
        bleed
        returnFocusFallback={returnFocusFallback}
      >
        <div className="flex max-h-[min(85vh,calc(100dvh-4rem))] min-h-0 flex-col">
          {quickLookBody}
          <div className="border-t border-lax-line">{quickLookFooter}</div>
        </div>
      </Dialog>
    </>
  );
}

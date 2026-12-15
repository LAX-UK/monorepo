"use client";

import {
  SaleroomDisplayBoard,
  SaleroomDisplayOverlay,
} from "@/features/saleroom/components/display/saleroom-display-board";
import { SaleroomDisplayPairing } from "@/features/saleroom/components/display/saleroom-display-pairing";
import { useDisplayPairing } from "@/features/saleroom/hooks/use-display-pairing";
import { useDisplayWakeLock } from "@/features/saleroom/hooks/use-display-wake-lock";
import { useSaleroomDisplayLive } from "@/features/saleroom/hooks/use-saleroom-display-live";
import {
  buildDisplayBoardVM,
  defaultDisplayBidCurrency,
} from "@/features/saleroom/lib/display-bid-ticks";
import { Button } from "@auction/ui/lax/button";

type Props = {
  saleId: string;
};

function DisplayLoadingShell() {
  return (
    <div
      data-lax-scheme="dark"
      className="flex min-h-dvh items-center justify-center bg-lax-canvas text-lax-muted"
    >
      Loading display…
    </div>
  );
}

export function SaleroomDisplayShell({ saleId }: Props) {
  const { state: pairingState, beginPairing, disconnect, isRestored } = useDisplayPairing(saleId);

  if (!isRestored) {
    return <DisplayLoadingShell />;
  }

  if (pairingState.phase === "authorized") {
    return (
      <SaleroomDisplayConnected
        saleId={saleId}
        displayToken={pairingState.displayToken}
        onDisconnect={disconnect}
      />
    );
  }

  const pairingPhase =
    pairingState.phase === "starting"
      ? "starting"
      : pairingState.phase === "waiting"
        ? "waiting"
        : pairingState.phase === "expired"
          ? "expired"
          : pairingState.phase === "error"
            ? "error"
            : "idle";

  return (
    <SaleroomDisplayPairing
      saleId={saleId}
      start={pairingState.phase === "waiting" ? pairingState.start : null}
      phase={pairingPhase}
      message={pairingState.phase === "error" ? pairingState.message : undefined}
      onBegin={() => void beginPairing()}
    />
  );
}

function SaleroomDisplayConnected({
  saleId,
  displayToken,
  onDisconnect,
}: {
  saleId: string;
  displayToken: string;
  onDisconnect: () => void;
}) {
  useDisplayWakeLock(true);
  const live = useSaleroomDisplayLive({
    saleId,
    displayToken,
    onUnauthorized: onDisconnect,
  });

  if (!live.snapshot) {
    return <DisplayLoadingShell />;
  }

  const betweenLots = live.snapshot.sessionStatus === "live" && live.snapshot.currentLotId == null;
  const boardVm = buildDisplayBoardVM(live.snapshot, live.bidLive, live.connectionStatus, {
    suppressPriceFlash: live.flash === "sold" || live.flash === "passed",
  });
  const priceCurrency = defaultDisplayBidCurrency(live.snapshot.currentLot?.estimate);

  return (
    <>
      <SaleroomDisplayBoard {...boardVm} />
      <SaleroomDisplayOverlay
        overlay={live.overlay}
        flash={live.flash}
        betweenLots={betweenLots}
        lastHammer={live.lastHammer}
        priceCurrency={priceCurrency}
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-lax-scheme="dark"
        onClick={onDisconnect}
        className="fixed right-4 bottom-4 z-50 opacity-0 hover:opacity-100 focus-visible:opacity-100"
      >
        Disconnect
      </Button>
    </>
  );
}

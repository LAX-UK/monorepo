"use client";

import { ClerkConsoleAlertsPanel } from "@/features/saleroom/components/clerk-console/clerk-console-alerts-panel";
import { ClerkConsoleLayout } from "@/features/saleroom/components/clerk-console/clerk-console-layout";
import { ClerkLiveActionBar } from "@/features/saleroom/components/clerk-console/clerk-live-action-bar";
import { ClerkReadOnlyView } from "@/features/saleroom/components/clerk-console/clerk-read-only-view";
import { ClerkSecondaryToolsRail } from "@/features/saleroom/components/clerk-console/clerk-secondary-tools-rail";
import { ClerkSessionBar } from "@/features/saleroom/components/clerk-console/clerk-session-bar";
import { ClerkSessionToolbar } from "@/features/saleroom/components/clerk-console/clerk-session-toolbar";
import { DisplayControlPanel } from "@/features/saleroom/components/clerk-console/display-control-panel";
import { LotOnBlockPanel } from "@/features/saleroom/components/clerk-console/lot-on-block-panel";
import { LotRunwayPanel } from "@/features/saleroom/components/clerk-console/lot-runway-panel";
import { SaleroomActivityLog } from "@/features/saleroom/components/clerk-console/saleroom-activity-log";
import { TelephoneLinesPanel } from "@/features/saleroom/components/clerk-console/telephone-lines-panel";
import { RoomSessionOpenBanner } from "@/features/saleroom/components/room-session-open-banner";
import { SaleroomLiveShell } from "@/features/saleroom/components/saleroom-live-shell";
import { useClerkConsoleModel } from "@/features/saleroom/hooks/use-clerk-console-model";
import { useClerkLotRosterSync } from "@/features/saleroom/hooks/use-clerk-lot-roster-sync";
import { useClerkPaddleRoster } from "@/features/saleroom/hooks/use-clerk-paddle-roster";
import { clerkLotSnapshot } from "@/features/saleroom/lib/clerk-commands.client";
import { clerkPhaseHasLotsToOffer } from "@/features/saleroom/lib/clerk-live-phase";
import { ClerkOfflineContext, isClerkOffline } from "@/features/saleroom/lib/clerk-offline";
import { ClerkRoomRecheckContext } from "@/features/saleroom/lib/clerk-room-recheck";
import { useClerkLotLiveBidState } from "@/hooks/use-clerk-lot-live-price";
import { useBrowserOnline } from "@/lib/connection/use-browser-online";
import type { AdminSaleroomLeftOpen } from "@/lib/data/http/admin-saleroom.types";
import type {
  AdminPaddleRosterEntry,
  AdminSaleroomSessionSnapshot,
  AdminTelephoneBookingRow,
} from "@/lib/data/http/admin.server";
import { mapAdminSaleroomSnapshotToSessionStatus } from "@/lib/saleroom/map-admin-saleroom-snapshot";
import { isSaleroomSessionActive } from "@/lib/saleroom/public-session-status";
import { notify } from "@/lib/ui/notify";
import type { Lot, SaleDeliveryMode, SaleroomDisplayOverlay } from "@auction/types";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";

/** Set once the console has mounted in this document; a later mount is a remount. */
let consoleMounted = false;

type Props = {
  saleId: string;
  saleTitle: string;
  deliveryMode?: SaleDeliveryMode;
  saleStatus?: string;
  initial: AdminSaleroomSessionSnapshot;
  lots: Lot[];
  telephoneBookings?: AdminTelephoneBookingRow[];
  paddleRoster?: AdminPaddleRosterEntry[];
  error?: string | null;
  actionError?: string | null;
  loadWarnings?: string[];
  registrationsHref?: string;
  paddleRosterEmpty?: boolean;
  checkedInRefresh?: boolean;
};

function ClerkConsoleInner({
  saleId,
  saleTitle,
  deliveryMode,
  saleStatus,
  lots: initialLots,
  telephoneBookings = [],
  paddleRoster: initialPaddleRoster = [],
  error,
  actionError,
  loadWarnings = [],
  registrationsHref,
  checkedInRefresh = false,
  initialDisplayOverlay = null,
  session,
  activityLog,
  liveFeed,
  resyncFromServer,
  leftOpen,
}: Omit<Props, "initial"> & {
  /** From the server render; shown only while the live session is still live or paused. */
  leftOpen: AdminSaleroomLeftOpen | null;
  session: ReturnType<
    typeof import("@/features/saleroom/hooks/use-staff-saleroom-live").useStaffSaleroomLive
  >["session"];
  activityLog: ReturnType<
    typeof import("@/features/saleroom/hooks/use-staff-saleroom-live").useStaffSaleroomLive
  >["activityLog"];
  liveFeed: ReturnType<
    typeof import("@/features/saleroom/hooks/use-staff-saleroom-live").useStaffSaleroomLive
  >["liveFeed"];
  resyncFromServer: ReturnType<
    typeof import("@/features/saleroom/hooks/use-staff-saleroom-live").useStaffSaleroomLive
  >["resyncFromServer"];
  initialDisplayOverlay?: SaleroomDisplayOverlay | null;
}) {
  const router = useRouter();
  const browserOnline = useBrowserOnline();
  const offline = isClerkOffline(session.connectionStatus, browserOnline);
  // The left-open facts were read when the page rendered. The console starts with an empty live
  // feed, so any room event in it is newer than that read: the room is in use, or its status
  // changed, and the banner no longer holds.
  const initialSessionStatus = useRef(sessionStatusOf(session)).current;
  const roomMoved = liveFeed.length > 0 || sessionStatusOf(session) !== initialSessionStatus;
  // The room is closed while this page is open (the sale was ended elsewhere): the props still
  // carry the sale's status from the render, so read the page again to show the sale as ended.
  const roomClosedHere = sessionStatusOf(session) === "ended" && initialSessionStatus !== "ended";
  const {
    lots: syncedLots,
    hammeredLotIds,
    applyLotSnapshot,
  } = useClerkLotRosterSync({ initialLots, liveFeed });
  const { roster: paddleRoster, refreshRoster } = useClerkPaddleRoster({
    saleId,
    initialRoster: initialPaddleRoster,
    pollIntervalMs: 15_000,
  });

  useEffect(() => {
    if (!checkedInRefresh) return;
    void refreshRoster().finally(() => {
      router.replace(`/admin/saleroom/${saleId}`, { scroll: false });
    });
  }, [checkedInRefresh, refreshRoster, router, saleId]);

  // The props are what the server rendered, which can be older than the room: after Try again on
  // the error boundary, or a page restored from the browser's cache. Read the session again from
  // the API on mount so the console never acts on a stale lot or status. A remount (Try again)
  // also refetches the page, so the lots, bookings and roster are current too.
  useEffect(() => {
    void resyncFromServer();
    if (consoleMounted) router.refresh();
    consoleMounted = true;
  }, [resyncFromServer, router]);

  // What every command control runs when a command fails or goes unanswered: refetch the page and
  // read the session again, so the clerk sees what the server holds before the error.
  const recheckRoom = useCallback(async () => {
    router.refresh();
    await resyncFromServer();
  }, [resyncFromServer, router]);

  const currentLotId = session.currentLotId;
  /** When the last live price (a socket bid update) was applied to the lot on the block. */
  const livePriceAtRef = useRef<number | null>(null);
  // Price and reserve of the lot on the block, read from the API whenever it changes (and on
  // mount), so a console reset or restored from cache never shows the price it was loaded with.
  // A later server render (a refresh) replaces it. A snapshot requested before the last live price
  // arrived is older than that price, so it is dropped rather than wind the price back.
  useEffect(() => {
    if (!currentLotId) return;
    let current = true;
    const requestedAt = Date.now();
    void clerkLotSnapshot({ saleId, lotId: currentLotId }).then((result) => {
      if (!current || !result.ok || !result.data) return;
      const livePriceAt = livePriceAtRef.current;
      if (livePriceAt !== null && livePriceAt >= requestedAt) return;
      applyLotSnapshot(result.data);
    });
    return () => {
      current = false;
    };
  }, [applyLotSnapshot, currentLotId, saleId]);

  useEffect(() => {
    if (roomClosedHere) router.refresh();
  }, [roomClosedHere, router]);

  useEffect(() => {
    if (!actionError) return;
    notify.error(actionError);
  }, [actionError]);

  const currentLotForBid = syncedLots.find((lot) => lot.id === currentLotId) ?? null;

  const liveBid = useClerkLotLiveBidState(
    currentLotId,
    currentLotForBid?.currentPrice ?? "0.00",
    paddleRoster,
  );
  livePriceAtRef.current = liveBid.livePriceAt ?? null;

  const model = useClerkConsoleModel({
    saleId,
    saleTitle,
    ...(deliveryMode ? { deliveryMode } : {}),
    ...(saleStatus ? { saleStatus } : {}),
    lots: syncedLots,
    telephoneBookings,
    paddleRoster,
    paddleRosterEmpty: paddleRoster.length === 0,
    hammeredLotIds,
    ...(registrationsHref ? { registrationsHref } : {}),
    loadWarnings,
    ...(error != null ? { error } : {}),
    session,
    activityLog,
    liveBid,
    offline,
  });

  const panelVariant = model.phaseLayout.toolsPresentation === "tabbed" ? "plain" : "bordered";

  return (
    <ClerkRoomRecheckContext.Provider value={recheckRoom}>
      <ClerkOfflineContext.Provider value={offline}>
        <ClerkConsoleLayout
          phaseLayout={model.phaseLayout}
          showActionBar={model.showActionBar}
          slots={{
            alerts: (
              <>
                {leftOpen && !roomMoved && isSaleroomSessionActive(model.action.sessionStatus) ? (
                  <RoomSessionOpenBanner
                    saleId={saleId}
                    leftOpen={leftOpen}
                    lotsStillOpen={clerkPhaseHasLotsToOffer(model.session.livePhase)}
                    surface="console"
                    onClosed={() => void resyncFromServer()}
                  />
                ) : null}
                <ClerkConsoleAlertsPanel
                  alerts={model.feedback.alerts}
                  {...(model.feedback.registrationsHref
                    ? { registrationsHref: model.feedback.registrationsHref }
                    : {})}
                />
              </>
            ),
            sessionBar: (
              <ClerkSessionBar
                session={model.session.session}
                currentLot={model.lot.currentLot}
                progress={model.lot.progress}
                leaderLabel={model.lot.liveBid.leaderLabel}
                leaderAmount={model.lot.liveBid.leaderAmount}
                mode={model.phaseLayout.sessionBarMode}
              />
            ),
            sessionToolbar: (
              <ClerkSessionToolbar
                saleId={saleId}
                livePhase={model.session.livePhase}
                sessionStatus={model.action.sessionStatus}
                sticky={model.phaseLayout.stickySessionToolbar}
                confirmFromServer={resyncFromServer}
              />
            ),
            runway: (
              <LotRunwayPanel
                saleId={saleId}
                lots={model.lot.lots}
                currentLotId={model.lot.currentLotId}
                sessionLive={model.action.sessionLive}
                sessionStatus={model.action.sessionStatus}
                policy={model.action.policy}
                betweenLots={model.lot.progress.betweenLots}
                nextLot={model.lot.nextLot}
                hammeredLotIds={hammeredLotIds}
              />
            ),
            onBlock: (
              <LotOnBlockPanel
                saleId={saleId}
                currentLotId={model.lot.currentLotId}
                lots={model.lot.lots}
                telephoneBookings={model.roster.telephoneBookings}
                paddleRoster={model.roster.paddleRoster}
                liveBid={model.lot.liveBid}
                nextLot={model.lot.nextLot}
                sessionLive={model.action.sessionLive}
                sessionStatus={model.action.sessionStatus}
                betweenLots={model.lot.progress.betweenLots}
                renderDock={({ hammerPrimary }) => (
                  <ClerkLiveActionBar
                    saleId={saleId}
                    currentLotId={model.lot.currentLotId}
                    canHammer={model.action.canHammer}
                    sessionLive={model.action.sessionLive}
                    nextLot={model.lot.nextLot}
                    policy={model.action.policy}
                    hammerPrimary={hammerPrimary}
                  />
                )}
              />
            ),
            tools: model.phaseLayout.readOnly ? (
              <SaleroomActivityLog entries={model.session.activityLog} panelVariant="bordered" />
            ) : (
              <ClerkSecondaryToolsRail
                phase={model.session.livePhase}
                phaseLayout={model.phaseLayout}
                pendingTelForLot={model.pendingTelForLot}
                slots={{
                  display: (
                    <DisplayControlPanel
                      saleId={saleId}
                      initialOverlay={initialDisplayOverlay}
                      panelVariant={panelVariant}
                    />
                  ),
                  telephone: (
                    <TelephoneLinesPanel
                      saleId={saleId}
                      currentLotId={model.lot.currentLotId}
                      rows={model.roster.telephoneBookings}
                      panelVariant={panelVariant}
                    />
                  ),
                  activity: (
                    <SaleroomActivityLog
                      entries={model.session.activityLog}
                      panelVariant={panelVariant}
                    />
                  ),
                }}
              />
            ),
            // An ended sale has no current lot to follow: its record is the activity.
            phoneView: model.phaseLayout.readOnly ? (
              <SaleroomActivityLog entries={model.session.activityLog} panelVariant="bordered" />
            ) : (
              <ClerkReadOnlyView
                currentLot={model.lot.currentLot}
                liveBid={model.lot.liveBid}
                activityLog={model.session.activityLog}
              />
            ),
          }}
        />
      </ClerkOfflineContext.Provider>
    </ClerkRoomRecheckContext.Provider>
  );
}

export function SaleroomClerkConsole(props: Props) {
  const initialSession = useMemo(
    () => mapAdminSaleroomSnapshotToSessionStatus(props.initial),
    [props.initial],
  );
  const initialDisplayOverlay = props.initial.session?.displayOverlay ?? null;

  return (
    <SaleroomLiveShell
      saleId={props.saleId}
      initial={initialSession}
      dbEvents={props.initial.events}
      trackLiveFeed
    >
      {({ session, activityLog, liveFeed, resyncFromServer }) => (
        <ClerkConsoleInner
          {...props}
          leftOpen={props.initial.leftOpen}
          initialDisplayOverlay={initialDisplayOverlay}
          session={session}
          activityLog={activityLog}
          liveFeed={liveFeed}
          resyncFromServer={resyncFromServer}
        />
      )}
    </SaleroomLiveShell>
  );
}

function sessionStatusOf(session: { status: string }): string {
  return session.status;
}

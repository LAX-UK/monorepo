"use client";

import { DashboardSliceErrorAlert } from "@/components/dashboard/dashboard-slice-error-alert";
import { PLATFORM_DEFAULT_CURRENCY } from "@/lib/money/currency";
import {
  cancelTelephoneBooking,
  fetchTelephoneBookingDetail,
  requestTelephoneBookingLimitIncrease,
} from "@/lib/telephone/telephone-booking-api";
import { telephoneBookingLoadFailure } from "@/lib/telephone/telephone-booking-load-failure";
import { presentTelephoneBookingStatus } from "@/lib/telephone/telephone-booking-status";
import type { TelephoneBookingDetail } from "@/lib/telephone/telephone-booking-types";
import { formatDateTime, formatMoney } from "@/lib/ui/format";
import { notify } from "@/lib/ui/notify";
import { Button } from "@auction/ui/lax/button";
import { EmptyState } from "@auction/ui/lax/empty-state";
import { MappedStatusBadge, defineStatusMap } from "@auction/ui/lax/status-badge";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { LimitIncreaseForm } from "./limit-increase-form";

/** Linked bids: winning is success (was the default badge), outbid neutral (was secondary). */
const presentLinkedBid = defineStatusMap<"winning" | "outbid">({
  winning: { label: "Winning", tone: "success" },
  outbid: { label: "Outbid", tone: "neutral" },
});

const LIVE_POLL_MS = 10_000;

type Props = {
  bookingId: string;
};

function shouldPollBooking(status: TelephoneBookingDetail["status"]): boolean {
  return status === "confirmed" || status === "in_progress";
}

export function TelephoneBidDetailContent({ bookingId }: Props) {
  const router = useRouter();
  const [booking, setBooking] = useState<TelephoneBookingDetail | null>(null);
  const [loadFailure, setLoadFailure] = useState<"not_found" | "unavailable" | null>(null);
  const [pending, startTransition] = useTransition();

  const loadDetail = useCallback(
    async (cancelled?: () => boolean) => {
      const result = await fetchTelephoneBookingDetail(bookingId);
      if (cancelled?.()) return null;
      if (result.kind !== "found") {
        setLoadFailure(result.kind);
        return null;
      }
      setLoadFailure(null);
      setBooking(result.booking);
      return result.booking;
    },
    [bookingId],
  );

  useEffect(() => {
    let cancelled = false;
    void loadDetail(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadDetail]);

  useEffect(() => {
    if (!booking || !shouldPollBooking(booking.status)) return;
    const id = window.setInterval(() => {
      void loadDetail(() => false);
    }, LIVE_POLL_MS);
    return () => window.clearInterval(id);
  }, [booking, loadDetail]);

  if (loadFailure) {
    return (
      <DashboardSliceErrorAlert failure={telephoneBookingLoadFailure(loadFailure, bookingId)} />
    );
  }

  if (!booking) {
    return <p className="font-body text-sm text-lax-muted">Loading booking…</p>;
  }

  const canRequestIncrease =
    (booking.status === "confirmed" || booking.status === "in_progress") &&
    booking.limitIncreaseRequestedAt == null;
  const canCancel = booking.status === "requested";
  const linkedBids = booking.linkedBids ?? [];
  const isLive = shouldPollBooking(booking.status);

  /** The API takes the amount in major units; pence stay whole until this last step. */
  const onLimitIncrease = (pence: number) =>
    new Promise<boolean>((resolve) => {
      startTransition(async () => {
        const result = await requestTelephoneBookingLimitIncrease(bookingId, pence / 100);
        if (!result.ok) {
          notify.error(result.message);
          resolve(false);
          return;
        }
        setBooking((prev) => (prev ? { ...prev, ...result.booking } : prev));
        notify.success("Limit increase requested");
        router.refresh();
        resolve(true);
      });
    });

  const onCancel = () => {
    startTransition(async () => {
      const result = await cancelTelephoneBooking(bookingId);
      if (!result.ok) {
        notify.error(result.message);
        return;
      }
      setBooking((prev) => (prev ? { ...prev, ...result.booking } : prev));
      notify.success("Booking cancelled");
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-lax-line bg-lax-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-headline text-lg font-semibold text-lax-fg">
              {booking.saleTitle ?? "Onsite sale"}
            </p>
            <p className="mt-1 font-body text-sm text-lax-muted">
              Requested {formatDateTime(booking.createdAt)}
            </p>
            {isLive ? (
              <p className="mt-1 font-body text-xs text-lax-muted">
                Standing refreshes every 10 seconds while your line is active.
              </p>
            ) : null}
          </div>
          <MappedStatusBadge status={booking.status} present={presentTelephoneBookingStatus} />
        </div>
        <dl className="mt-6 grid gap-4 sm:grid-cols-2 font-body text-sm">
          <div>
            <dt className="text-xs text-lax-muted">Phone</dt>
            <dd className="mt-1 text-lax-fg">{booking.phoneE164}</dd>
          </div>
          <div>
            <dt className="text-xs text-lax-muted">Authorised max</dt>
            <dd className="mt-1 text-lax-fg">
              {booking.authorizedMax
                ? formatMoney(booking.authorizedMax, PLATFORM_DEFAULT_CURRENCY)
                : "Not set"}
            </dd>
          </div>
          {booking.limitIncreaseRequestedAt ? (
            <div className="sm:col-span-2">
              <dt className="text-xs text-lax-muted">Limit increase pending</dt>
              <dd className="mt-1 text-lax-fg">
                {booking.limitIncreaseAmount
                  ? formatMoney(booking.limitIncreaseAmount, PLATFORM_DEFAULT_CURRENCY)
                  : "Awaiting staff approval"}
              </dd>
            </div>
          ) : null}
          {booking.buyerNotes ? (
            <div className="sm:col-span-2">
              <dt className="text-xs text-lax-muted">Your notes</dt>
              <dd className="mt-1 text-lax-fg">{booking.buyerNotes}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      <div className="rounded-xl border border-lax-line bg-lax-surface p-6">
        <h2 className="font-headline text-base font-semibold text-lax-fg">Bids on your behalf</h2>
        {linkedBids.length === 0 ? (
          <EmptyState
            size="compact"
            headingLevel="h3"
            illustration="gavel"
            title="No telephone bids placed yet"
            description="Your clerk will bid for you during the live call."
          />
        ) : (
          <ul className="mt-4 divide-y divide-lax-line">
            {linkedBids.map((bid) => (
              <li key={bid.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-body text-sm text-lax-fg tabular-nums">
                    {formatMoney(bid.amount, PLATFORM_DEFAULT_CURRENCY)}
                  </p>
                  <p className="font-body text-xs text-lax-muted">
                    {formatDateTime(bid.createdAt)}
                  </p>
                </div>
                <MappedStatusBadge
                  status={bid.isWinning ? "winning" : "outbid"}
                  present={presentLinkedBid}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {canRequestIncrease ? (
        <LimitIncreaseForm
          currentMax={booking.authorizedMax}
          currentMaxLabel={
            booking.authorizedMax
              ? formatMoney(booking.authorizedMax, PLATFORM_DEFAULT_CURRENCY)
              : "Not set"
          }
          pending={pending}
          onRequest={onLimitIncrease}
        />
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" size="sm" asChild>
          <Link href="/bids#telephone-bids">Back to list</Link>
        </Button>
        {canCancel ? (
          <Button variant="secondary" size="sm" disabled={pending} onClick={onCancel}>
            Cancel booking
          </Button>
        ) : null}
      </div>
    </div>
  );
}

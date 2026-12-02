"use client";

import { buildRequestViewingMailto } from "@/lib/onsite/request-viewing-mailto";
import { salePath } from "@/lib/seo/url";
import type { Sale } from "@auction/types";
import { Button, type ButtonProps } from "@auction/ui/lax/button";
import { CalendarPlus } from "lucide-react";
import { useCallback } from "react";

/** What the calendar file is written from; a caller need not hand over the whole sale. */
export type CalendarSale = Pick<Sale, "id" | "title" | "startTime" | "endTime">;

type Props = {
  sale: CalendarSale;
  lotTitle: string;
  locationLine: string;
  className?: string;
  size?: ButtonProps["size"];
};

function escapeIcsText(s: string): string {
  return s.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll(",", "\\,");
}

/** Client-only .ics download for the onsite sale window. */
export function AddSaleToCalendarButton({ sale, lotTitle, locationLine, className, size }: Props) {
  const onClick = useCallback(() => {
    const uid = `${sale.id}@lax.bid`;
    const dtStamp = `${new Date().toISOString().replaceAll(/[-:]/g, "").slice(0, 15)}Z`;
    const start = new Date(sale.startTime);
    const end = new Date(sale.endTime);
    const fmt = (d: Date) =>
      Number.isFinite(d.getTime())
        ? `${d.toISOString().replaceAll(/[-:]/g, "").slice(0, 15)}Z`
        : dtStamp;
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//LAX Bid//Lot//EN",
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${escapeIcsText(sale.title)} — ${escapeIcsText(lotTitle)}`,
      `DESCRIPTION:${escapeIcsText(`View catalogue: ${typeof window !== "undefined" ? window.location.origin : ""}${salePath(sale)}`)}`,
      `LOCATION:${escapeIcsText(locationLine || "See sale page")}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sale.title.replaceAll(/[^\w-]+/g, "-").slice(0, 40)}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }, [lotTitle, locationLine, sale]);

  return (
    <Button type="button" variant="secondary" size={size} className={className} onClick={onClick}>
      <CalendarPlus className="mr-2 size-4" aria-hidden />
      Add to calendar
    </Button>
  );
}

type MailProps = {
  sale: Pick<Sale, "id" | "title">;
  lotTitle: string;
  subjectPrefix?: string;
  className?: string;
};

export function RequestViewingMailtoButton({
  sale,
  lotTitle,
  subjectPrefix = "Viewing request",
  className,
}: MailProps) {
  const href = buildRequestViewingMailto({
    sale,
    lotTitle,
    subjectPrefix,
    request: "a viewing or phone bidding",
  });
  return (
    <Button type="button" variant="secondary" className={className} asChild>
      <a href={href} suppressHydrationWarning>
        Request appointment
      </a>
    </Button>
  );
}

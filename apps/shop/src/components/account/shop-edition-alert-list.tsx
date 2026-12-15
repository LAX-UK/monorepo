"use client";

import { stopEditionAlert } from "@/app/actions/artwork-interest.actions";
import { ShopMediaImage } from "@/components/media/shop-media-image";
import { ShopInlineLink } from "@/components/shop-inline-link";
import { SHOP_MEDIA_LABELS } from "@/lib/media/shop-media-labels";
import { LONDON_TIME_ZONE, formatDate } from "@auction/datetime";
import type { EditionAlert } from "@auction/shop-contracts";
import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
import { useState, useTransition } from "react";

function AlertRow({ alert }: { alert: EditionAlert }) {
  const [stopped, setStopped] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const href = `/artworks/${encodeURIComponent(alert.artworkSlug)}`;

  return (
    <li className="shop-alerts__row">
      <div className="shop-alerts__thumb">
        <ShopMediaImage
          src={alert.imageUrl}
          // alt: the row's title link names the work
          alt=""
          label={SHOP_MEDIA_LABELS.artwork}
          sizes="64px"
          className="absolute inset-0 size-full"
        />
      </div>
      <div className="min-w-0">
        <p className="shop-alerts__title">
          <ShopInlineLink href={href}>{alert.artworkTitle}</ShopInlineLink>
        </p>
        <p className="shop-alerts__meta">
          {alert.artistName} · Asked on{" "}
          {formatDate(new Date(alert.createdAt), LONDON_TIME_ZONE, {
            month: "short",
            engineSept: true,
          })}
        </p>
        {failure ? <Notice tone="danger" alert className="mt-2" title={failure} /> : null}
      </div>
      <output aria-live="polite">
        {stopped ? (
          <p className="shop-alerts__stopped">Stopped</p>
        ) : (
          <Button
            type="button"
            disabled={pending}
            aria-busy={pending || undefined}
            aria-label={`Stop the alert for ${alert.artworkTitle}`}
            onClick={() => {
              setFailure(null);
              startTransition(async () => {
                const result = await stopEditionAlert(alert.id);
                if (result.ok) setStopped(true);
                else setFailure(result.message);
              });
            }}
          >
            {pending ? "Stopping…" : "Stop"}
          </Button>
        )}
      </output>
    </li>
  );
}

/** Waiting edition alerts in Your orders, each with a way to stop it. */
export function ShopEditionAlertList({ alerts }: { alerts: EditionAlert[] }) {
  return (
    <ul className="shop-alerts__list">
      {alerts.map((alert) => (
        <AlertRow key={alert.id} alert={alert} />
      ))}
    </ul>
  );
}

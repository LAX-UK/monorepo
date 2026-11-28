"use client";

import { adminAtgSaleLinkAction } from "@/lib/actions/admin-atg";
import { notify } from "@/lib/ui/notify";
import { Button } from "@auction/ui/components/button";
import { Input } from "@auction/ui/components/input";
import { Label } from "@auction/ui/components/label";
import { ExternalLinkIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type Props = {
  saleId: string;
  /** The saved link, or null when none is set. */
  whiteLabelUrl: string | null;
  canManage: boolean;
  /** The LAX Auctions host the link must be on; named in the hint and placeholder. */
  whiteLabelHost: string;
  /** Why the sale's state keeps the link as it is (cancelled, on lax.bid); read-only then. */
  lockedReason?: string | undefined;
};

/**
 * The sale's page on LAX Auctions. Visitors' Register and Bid buttons open it; with none set
 * they open the LAX Auctions home. Editable at any time, even after the auction is published.
 */
export function AtgSaleLinkSection({
  saleId,
  whiteLabelUrl,
  canManage,
  whiteLabelHost,
  lockedReason,
}: Props) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(whiteLabelUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  const dirty = value.trim() !== (whiteLabelUrl ?? "");
  const readOnly = !canManage || Boolean(lockedReason);
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  function save(next: string | null = value.trim() || null) {
    startTransition(async () => {
      const result = await adminAtgSaleLinkAction(saleId, next);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setValue(result.data?.whiteLabelUrl ?? "");
      notify.success(
        result.data?.whiteLabelUrl ? "LAX Auctions sale link saved" : "Sale link cleared",
      );
      router.refresh();
    });
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-3">
      <div className="space-y-1">
        <h3 id={`${id}-heading`} className="font-medium text-on-surface">
          LAX Auctions sale link
        </h3>
        <p id={hintId} className="text-sm text-on-surface-variant [overflow-wrap:anywhere]">
          The sale&apos;s page on LAX Auctions, for example https://{whiteLabelHost}
          /auctions/9846/laxc10004. Register and Bid buttons open it; without it they open the LAX
          Auctions home.
        </p>
      </div>
      {readOnly ? (
        <div className="space-y-1">
          {whiteLabelUrl ? (
            <a
              href={whiteLabelUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 break-all text-sm text-primary underline-offset-4 hover:underline"
            >
              {whiteLabelUrl}
              <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <p className="text-sm text-on-surface">Not set</p>
          )}
          {lockedReason ? (
            <p className="text-xs text-on-surface-variant">
              Fixed: {lockedReason.charAt(0).toLowerCase()}
              {lockedReason.slice(1)}.
            </p>
          ) : null}
          {/* A stale link can always be removed, even where none can be set. */}
          {lockedReason && canManage && whiteLabelUrl ? (
            <div className="space-y-1.5 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => save(null)}
              >
                Clear link
              </Button>
              {error ? (
                <p id={errorId} role="alert" className="text-sm text-error">
                  {error}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={id}>Sale link</Label>
            <Input
              id={id}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder={`https://${whiteLabelHost}/auctions/…`}
              value={value}
              disabled={pending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${hintId} ${errorId}` : hintId}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
            />
            {error ? (
              <p id={errorId} role="alert" className="text-sm text-error">
                {error}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={!dirty || pending}
            onClick={() => save()}
          >
            Save link
          </Button>
        </div>
      )}
    </section>
  );
}

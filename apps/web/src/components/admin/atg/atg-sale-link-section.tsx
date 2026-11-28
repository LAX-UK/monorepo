"use client";

import { adminAtgSaleLinkAction } from "@/lib/actions/admin-atg";
import { notify } from "@/lib/ui/notify";
import { Button } from "@auction/ui/components/button";
import { Input } from "@auction/ui/components/input";
import { Label } from "@auction/ui/components/label";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type Props = {
  saleId: string;
  /** The saved link, or null when none is set. */
  whiteLabelUrl: string | null;
  canManage: boolean;
};

/**
 * The sale's page on LAX Auctions. Visitors' Register and Bid buttons open it; with none set
 * they open the White Label home. Editable at any time, even after the auction is published.
 */
export function AtgSaleLinkSection({ saleId, whiteLabelUrl, canManage }: Props) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(whiteLabelUrl ?? "");
  const dirty = value.trim() !== (whiteLabelUrl ?? "");

  function save() {
    startTransition(async () => {
      const result = await adminAtgSaleLinkAction(saleId, value.trim() || null);
      if (!result.ok) {
        notify.error(result.error);
        return;
      }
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
        <p className="text-sm text-on-surface-variant">
          The sale&apos;s page on LAX Auctions, for example
          https://auctions.lax.bid/auctions/9846/laxc10004. Register and Bid buttons open it;
          without it they open the LAX Auctions home.
        </p>
      </div>
      {canManage ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={id}>Sale link</Label>
            <Input
              id={id}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://auctions.lax.bid/auctions/…"
              value={value}
              disabled={pending}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <Button type="button" variant="secondary" disabled={!dirty || pending} onClick={save}>
            Save link
          </Button>
        </div>
      ) : (
        <p className="text-sm text-on-surface">{whiteLabelUrl ?? "Not set"}</p>
      )}
    </section>
  );
}

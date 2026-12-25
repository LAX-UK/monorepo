"use client";

import { Button } from "@auction/ui/lax/button";
import { Dialog } from "@auction/ui/lax/dialog";
import { Share } from "lucide-react";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Instructions for adding the site to the iOS home screen (required for Safari web push). */
export function IosInstallSheet({ open, onOpenChange }: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add lax to your home screen"
      description="On iPhone and iPad, browser push alerts only work when you open lax from your home screen."
      footer={
        <Button type="button" variant="primary" onClick={() => onOpenChange(false)}>
          Got it
        </Button>
      }
    >
      <ol className="space-y-3 text-lax-ui text-lax-fg">
        <li className="flex items-start gap-3">
          <Share className="mt-0.5 size-4 shrink-0 text-lax-info-dot" aria-hidden />
          <span>
            Tap <strong>Share</strong> in Safari (or your browser menu).
          </span>
        </li>
        <li>
          Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
        </li>
        <li>
          Open lax from the new icon on your home screen, then return here to enable push alerts.
        </li>
      </ol>
    </Dialog>
  );
}

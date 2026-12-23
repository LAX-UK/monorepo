"use client";

import { DrawerPanel } from "@auction/ui/lax/drawer-panel";
import type { ReactNode } from "react";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  preview?: ReactNode;
  children: ReactNode;
};

/** Responsive inspector for editing one media item without cluttering the gallery grid. */
export function CatalogMediaInspector({
  open,
  onOpenChange,
  title,
  description,
  preview,
  children,
}: Props) {
  return (
    <DrawerPanel
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      {...(description ? { description } : {})}
      bodyLabel={title}
    >
      <div className="space-y-4">
        {preview ? <div className="overflow-hidden rounded-lax-card">{preview}</div> : null}
        {children}
      </div>
    </DrawerPanel>
  );
}

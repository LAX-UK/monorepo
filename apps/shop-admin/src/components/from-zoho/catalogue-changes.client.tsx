"use client";

import { adminMutationErrorMessage } from "@/lib/admin-mutation-message";
import { updateCatalogueFromZoho } from "@/server/application/admin-catalogue-change-actions.server";
import { changeRows } from "@/server/domain/zoho-link.vm";
import type { AdminCatalogueChange, AdminCatalogueCopy } from "@auction/shop-contracts";
import {
  type CatalogueChange,
  CatalogueChanges as KitCatalogueChanges,
  toast,
  useStaffAccess,
} from "@auction/staff-ui";
import { useRouter } from "next/navigation";

const COPY_WORDS: Record<AdminCatalogueCopy, { name: string; now: string }> = {
  lax_art: { name: "lax.art listing", now: "lax.art now" },
  bid_lot: { name: "Bid lot", now: "Bid lot now" },
};

/** What a person may do here: the same two capabilities as making the copy in the first place. */
export function useCanUpdateFromZoho(): boolean {
  const access = useStaffAccess();
  return access.can("catalogue.write") && access.can("artwork_register.review");
}

/** LAX Admin's catalogue change in the kit's terms. */
export function toCatalogueChange(change: AdminCatalogueChange): CatalogueChange {
  const words = COPY_WORDS[change.copy];
  return {
    key: change.copy,
    name: words.name,
    nowHeading: words.now,
    draft: change.state === "draft",
    canUpdate: change.canUpdate,
    rows: changeRows(change.comparison),
    note: change.note,
  };
}

/**
 * The copies of one artwork that differ from Zoho (the kit's `CatalogueChanges`), updated through
 * LAX Admin's API. Renders nothing when they all match.
 */
export function CatalogueChanges({
  registerId,
  changes,
}: {
  registerId: string;
  changes: readonly AdminCatalogueChange[];
}) {
  const router = useRouter();
  const canUpdate = useCanUpdateFromZoho();

  async function update(key: string): Promise<string | null> {
    const copy = key as AdminCatalogueCopy;
    const result = await updateCatalogueFromZoho({ registerId, copy });
    if (!result.ok) return adminMutationErrorMessage(result);
    toast.success(
      result.data.updated.length > 0
        ? `${COPY_WORDS[copy].name} updated from Zoho`
        : `${COPY_WORDS[copy].name} already matches Zoho`,
    );
    router.refresh();
    return null;
  }

  return (
    <KitCatalogueChanges
      changes={changes.map(toCatalogueChange)}
      permitted={canUpdate}
      onUpdate={update}
    />
  );
}

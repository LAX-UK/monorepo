"use server";

import { homeBlockSection } from "@/components/admin/home/home-block-section";
import { HomeBlockFrame } from "@/components/admin/home/home-blocks";
import { getHomeModel } from "@/lib/admin/home/home-model.server";
import type { HomeRefreshResult } from "@/lib/admin/home/home-refresh-result";
import { HOME_BLOCK_IDS } from "@/lib/admin/home/home-registry";
import { type HomeSearchParams, parseHomeUrlState } from "@/lib/admin/home/home-url-state";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { AdminSessionExpiredError } from "@/lib/data/http/admin-session-expired";
import { ADMIN_HOME_ACCESS } from "@/lib/navigation/staff-nav-access";
import { NO_STAFF_ROLES } from "@auction/types";

const isBlockId = (value: unknown): value is (typeof HOME_BLOCK_IDS)[number] =>
  (HOME_BLOCK_IDS as readonly unknown[]).includes(value);

/**
 * Draws one block of Home again for the person and the URL's state (H25): the same block the page
 * streams, from the same model, so a refreshed block is the one it replaces. A read that fails
 * answers "failed" and nothing is drawn, so the figures on screen stay.
 */
export async function refreshHomeBlock(
  blockId: string,
  state: unknown,
): Promise<HomeRefreshResult> {
  if (!isBlockId(blockId)) return { status: "gone" };
  const now = new Date();
  const user = await requireAdminCapability(ADMIN_HOME_ACCESS, "/admin");
  const model = getHomeModel(
    { staffRoles: user.staffRoles ?? NO_STAFF_ROLES },
    parseHomeUrlState((state ?? {}) as HomeSearchParams),
  );
  const block = model.blocks.find((candidate) => candidate.id === blockId);
  if (!block) return { status: "gone" };

  let load: Awaited<ReturnType<typeof block.load>>;
  try {
    load = await block.load();
  } catch (error) {
    if (error instanceof AdminSessionExpiredError) return { status: "signedOut" };
    return { status: "failed" };
  }
  if (load.status === "forbidden") return { status: "gone" };
  if (load.status === "unavailable") return { status: "failed" };

  const { departmentFilter } = model;
  return {
    status: "ready",
    node: (
      <HomeBlockFrame
        block={block}
        skeleton={null}
        now={now}
        departmentFilter={departmentFilter}
        resetKey={now.getTime()}
      >
        {homeBlockSection(block, { now, departmentFilter })}
      </HomeBlockFrame>
    ),
  };
}

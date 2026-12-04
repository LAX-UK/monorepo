import type { IAbsenteeBidRepository } from "@auction/persistence/interfaces";
import { ABSENTEE_EXECUTING_LEASE_MS } from "./absentee-bid.service.js";

/** Open lots whose pre-sale maximums still wait to be bid, for the lifecycle tick to offer to the replay again. */
export function createAbsenteeReplayBacklog(
  repo: Pick<IAbsenteeBidRepository, "listActiveLotIdsAwaitingReplay">,
  now: () => Date = () => new Date(),
): { listLotIdsAwaitingReplay(limit: number): Promise<string[]> } {
  return {
    listLotIdsAwaitingReplay: (limit) =>
      repo.listActiveLotIdsAwaitingReplay(
        limit,
        new Date(now().getTime() - ABSENTEE_EXECUTING_LEASE_MS),
      ),
  };
}

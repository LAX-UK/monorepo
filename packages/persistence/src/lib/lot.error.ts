import { STALE_EDIT_CODE } from "@auction/validators";

/** Shared catalogue/lot error used by persistence soft-delete paths and api services. */
export class LotError extends Error {
  readonly code?: string | undefined;
  readonly meta?: Record<string, unknown>;

  constructor(
    message: string,
    readonly status: number = 400,
    code?: string,
    meta?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "LotError";
    if (code !== undefined) this.code = code;
    if (meta !== undefined) this.meta = meta;
  }
}

/** Code of the {@link LotError} a status-guarded lot update throws when the lot moved on. */
export const LOT_STATUS_CHANGED_CODE = "lot_status_changed";

/** What staff are told when a lot changed status between their read and their write. */
export const LOT_CHANGED_MESSAGE = "This lot was changed by someone else. Reload and try again.";

/** The 409 for an edit made on a lot or sale that someone else has saved since it was loaded. */
export function staleEditError(noun: "lot" | "sale", currentUpdatedAt: Date | null): LotError {
  return new LotError(
    `This ${noun} was updated by someone else. Reload and try again.`,
    409,
    STALE_EDIT_CODE,
    currentUpdatedAt ? { currentUpdatedAt: currentUpdatedAt.toISOString() } : undefined,
  );
}

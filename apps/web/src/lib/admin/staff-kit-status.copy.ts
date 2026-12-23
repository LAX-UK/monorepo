import { STAFF_LOT_STATUS_LABEL } from "@auction/domain";
import type { StatusPresentation } from "@auction/staff-ui";
import type { LotStatus } from "@auction/types";

/** Every lot status, so a new one fails to compile until it has a staff label. */
export const LOT_STATUS: Record<LotStatus, StatusPresentation> = {
  draft: { label: STAFF_LOT_STATUS_LABEL.draft, tone: "neutral" },
  scheduled: { label: STAFF_LOT_STATUS_LABEL.scheduled, tone: "info" },
  active: { label: STAFF_LOT_STATUS_LABEL.active, tone: "live", live: true },
  ended: { label: STAFF_LOT_STATUS_LABEL.ended, tone: "neutral" },
  cancelled: { label: STAFF_LOT_STATUS_LABEL.cancelled, tone: "danger" },
  voided: { label: STAFF_LOT_STATUS_LABEL.voided, tone: "danger" },
};

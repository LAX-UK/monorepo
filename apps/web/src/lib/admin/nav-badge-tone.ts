import type { AdminNavCounts } from "@/lib/data/http/admin-nav-counts.types";
import type { NavBadgeTone } from "@/lib/shell/contracts";
import {
  HOME_QUEUE_RULES,
  type HomeQueueId,
  type HomeQueueTone,
  homeQueueTone,
} from "@auction/validators";

export const NAV_BADGE_TONE: Record<HomeQueueTone, NavBadgeTone> = {
  neutral: "default",
  warning: "warning",
  danger: "danger",
};

/**
 * What the counts the web holds say about how late a queue is. The queues counted per person carry
 * their own late counts; the shared ones are drawn in the tone the API computed from the queue's
 * ages (`counts.tones`), by the same rule.
 */
function lateness(id: HomeQueueId, counts: AdminNavCounts) {
  switch (id) {
    case "data_requests":
      return { pastDeadline: counts.dataRequestsOverdue };
    case "private_sales":
      return { pastDeadline: counts.privateSalesUrgent };
    case "enquiries":
      return { pastTarget: counts.enquiriesLate };
    case "inbox":
      return { pastTarget: counts.inboxOverdueForYou };
    default:
      return {};
  }
}

/**
 * The tone of a menu badge: the Needs you row's own tone for that queue. Red only past a legal or
 * agreed deadline, amber past our own target, everything else neutral (H17). A queue the API told
 * the tone of uses it; the rest are worked out here with the same rule and inputs.
 */
export function queueBadgeTone(
  id: HomeQueueId,
  count: number,
  counts: AdminNavCounts,
): NavBadgeTone {
  const told = counts.tones?.[id];
  if (told) return NAV_BADGE_TONE[told];
  return NAV_BADGE_TONE[
    homeQueueTone(HOME_QUEUE_RULES[id], {
      count,
      oldestAgeMinutes: null,
      pastDeadline: 0,
      ...lateness(id, counts),
    })
  ];
}

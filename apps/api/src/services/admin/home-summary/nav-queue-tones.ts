import type { HomeQueueAges } from "@auction/persistence/interfaces";
import type { HomeQueueTones } from "@auction/validators";
import type { AdminNavCountKey } from "../admin-nav-count-keys.js";
import { queueTone } from "./home-queue-tone.js";
import { HOME_QUEUES } from "./home-queues.js";

/**
 * The tone of every queue the shared nav counts feed, drawn from the same rule and the same ages
 * Needs you uses. The menu is told these, so a badge is never redder than its row.
 */
export function navQueueTones(
  counts: Partial<Record<AdminNavCountKey, number | null>>,
  ages: HomeQueueAges,
  now: Date,
): HomeQueueTones {
  const tones: HomeQueueTones = {};
  for (const def of HOME_QUEUES) {
    if (def.source.from !== "nav") continue;
    const count = counts[def.source.key as AdminNavCountKey];
    if (typeof count !== "number" || count <= 0) continue;
    tones[def.id] = queueTone(def, { count, overdue: 0 }, ages, now);
  }
  return tones;
}

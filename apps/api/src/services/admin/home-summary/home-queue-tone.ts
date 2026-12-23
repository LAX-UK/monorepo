import type { HomeQueueAge, HomeQueueAges } from "@auction/persistence/interfaces";
import { type HomeQueueTone, homeQueueTone } from "@auction/validators";
import type { HomeQueueDefinition } from "./home-queues.js";

const MINUTE = 60_000;

/** What a queue's counter reports about the items in it. */
export type CountedQueue = {
  count: number;
  /** Items past a legal or agreed date that the counter itself knows of. */
  overdue: number;
  /** Items past our own reply time that the counter itself knows of. */
  pastTarget?: number;
};

export type QueueAging = {
  age: HomeQueueAge | undefined;
  oldestAgeMinutes: number | undefined;
  pastDeadline: number;
};

/** How long a queue's oldest item has waited, and how many are past a deadline. */
export function queueAging(
  def: HomeQueueDefinition,
  counted: CountedQueue,
  ages: HomeQueueAges,
  now: Date,
): QueueAging {
  const age = def.age ? ages[def.age] : undefined;
  const oldestAgeMinutes = age?.oldestAt
    ? Math.max(0, Math.floor((now.getTime() - age.oldestAt.getTime()) / MINUTE))
    : undefined;
  return {
    age,
    oldestAgeMinutes,
    pastDeadline: Math.max(counted.overdue, age?.pastDeadline ?? 0),
  };
}

/**
 * The tone of one queue: the single rule both the Needs you row and the menu badge are drawn
 * from, so they cannot disagree.
 */
export function queueTone(
  def: HomeQueueDefinition,
  counted: CountedQueue,
  ages: HomeQueueAges,
  now: Date,
): HomeQueueTone {
  const { oldestAgeMinutes, pastDeadline } = queueAging(def, counted, ages, now);
  return homeQueueTone(def.rule, {
    count: counted.count,
    oldestAgeMinutes: oldestAgeMinutes ?? null,
    pastDeadline,
    ...(counted.pastTarget !== undefined ? { pastTarget: counted.pastTarget } : {}),
  });
}

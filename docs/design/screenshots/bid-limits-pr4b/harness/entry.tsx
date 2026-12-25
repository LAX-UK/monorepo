import { NotificationRow } from "@/components/dashboard/notifications/notification-row";
import { inboxRowView } from "@/lib/notifications/inbox-row.vm";
import type { UserNotificationListItem } from "@auction/types";
import { createRoot } from "react-dom/client";

/**
 * The notification list as the inbox draws it: the real `NotificationRow` over rows built by the
 * real `inboxRowView`, with made-up notifications. The first row is the capped-maximum notice, in
 * the words the worker writes; the others are existing kinds, for comparison.
 */
const now = Date.now();
const accounts = {
  currentId: "personal-1",
  options: [{ id: "personal-1", kind: "personal" as const, name: "Personal", initials: "P" }],
} as never;

const item = (
  id: string,
  type: string,
  title: string,
  message: string,
  minutesAgo: number,
  read: boolean,
): UserNotificationListItem => ({
  id,
  userId: "u1",
  type,
  title,
  message,
  lotId: "6f1c2f86-6b52-4d58-a8f4-9d2f6a1f1c11",
  submissionId: null,
  legalEntityId: null,
  read,
  createdAt: new Date(now - minutesAgo * 60_000),
  account: null,
  needsAction: false,
});

const items = [
  item(
    "n1",
    "bid_amount_capped",
    "Your maximum on lot 12 was lowered",
    "Your maximum was above £100,000,000, the most lax bid accepts on this lot, so we bid up to £100,000,000 for you.",
    4,
    false,
  ),
  item(
    "n2",
    "outbid",
    "You have been outbid",
    'Another bidder placed a higher bid on "Harbour at dusk".',
    90,
    true,
  ),
  item(
    "n3",
    "bid_refused_limit",
    'Your bid on "Harbour at dusk" wasn\'t placed',
    "Your bid of £60,000 for Northbank Gallery wasn't placed: it's above the £50,000 a lot your authorisation allows.",
    300,
    true,
  ),
];

const noop = () => undefined;
(window as unknown as { mountList: () => void }).mountList = () => {
  createRoot(document.getElementById("root") as HTMLElement).render(
    <main className="mx-auto max-w-[960px] p-4 md:p-8">
      <ul className="divide-y divide-lax-line rounded-lax-card border border-lax-line bg-lax-surface">
        {items.map((i) => (
          <NotificationRow
            key={i.id}
            row={inboxRowView(i, accounts, new Set())}
            archived={false}
            selection={{ selected: false, onSelectedChange: noop }}
            actions={{
              onOpened: noop,
              onNavigate: noop,
              onMarkRead: noop,
              onArchive: noop,
              onMute: noop,
            }}
          />
        ))}
      </ul>
    </main>,
  );
};

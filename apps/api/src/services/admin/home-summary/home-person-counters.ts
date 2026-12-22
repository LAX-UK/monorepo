import {
  ENQUIRIES_ACCESS,
  ENQUIRY_ASSIGN_ACCESS,
  ENQUIRY_ROUTING_MANAGE_ACCESS,
  MARKETING_ENQUIRIES_ACCESS,
  userHasAccessTo,
} from "@auction/types";
import { adminEnquiryListQuerySchema } from "@auction/validators";
import { enquiryViewerFor } from "../../../middleware/enquiry-viewer.js";
import type { IMarketingEnquiryDesk } from "../../interfaces/marketing-enquiry-service.js";
import { dealViewerFrom } from "../../private-sale-deal/deal-viewer.js";
import type { HomeCounterViewer, IHomeQueueCounters } from "./home-queue-counters.js";

type InboxSummaryReader = {
  summary(userId: string): Promise<{ mine: { waiting: number; overdue: number } }>;
};

type DealAttentionReader = {
  attentionCount(viewer: ReturnType<typeof dealViewerFrom>): Promise<{
    total: number;
    urgent: number;
  }>;
};

export type HomePersonCountersDeps = {
  inbox: InboxSummaryReader;
  enquiries: Pick<IMarketingEnquiryDesk, "list">;
  privateSales: DealAttentionReader;
  now?: () => Date;
};

/**
 * The per-person counters behind the menu's Inbox, Enquiries and Private sales badges, read from
 * the same services those badges' endpoints call, for the person asking, with the menu's own
 * rules about whose queue is counted. A person without the page's capability gets 0 here and is
 * never asked: Home only reads a queue the menu item's own capability opens.
 */
export function createHomePersonCounters(
  deps: HomePersonCountersDeps,
): Pick<IHomeQueueCounters, "inbox" | "enquiries" | "privateSales"> {
  const now = deps.now ?? (() => new Date());
  return {
    async inbox(viewer: HomeCounterViewer) {
      const { mine } = await deps.inbox.summary(viewer.userId);
      return { waiting: mine.waiting, overdue: mine.overdue };
    },

    async enquiries(viewer: HomeCounterViewer) {
      const can = (requirement: Parameters<typeof userHasAccessTo>[2]) =>
        userHasAccessTo(viewer.role, viewer.staffRoles, requirement);
      // As the Enquiries screen decides: someone who only works their own queue counts that queue;
      // someone who triages also counts the ones nobody has taken yet.
      const triages = can(MARKETING_ENQUIRIES_ACCESS) || can(ENQUIRY_ROUTING_MANAGE_ACCESS);
      const ownQueueOnly = can(ENQUIRIES_ACCESS) && !triages;
      const views =
        ownQueueOnly || !can(ENQUIRY_ASSIGN_ACCESS)
          ? (["assigned_to_me"] as const)
          : (["assigned_to_me", "unassigned"] as const);
      const staff = enquiryViewerFor(viewer.userId, viewer.role, viewer.staffRoles);
      const pages = await Promise.all(
        views.map((view) =>
          deps.enquiries.list(staff, adminEnquiryListQuerySchema.parse({ view, limit: 100 })),
        ),
      );
      const waiting = pages.flatMap((page) => page.items).filter((item) => item.status === "new");
      const nowMs = now().getTime();
      const late = waiting.filter((item) => Date.parse(item.replyDueAt) < nowMs);
      return { waiting: waiting.length, late: late.length };
    },

    privateSales(viewer: HomeCounterViewer) {
      return deps.privateSales.attentionCount(
        dealViewerFrom(viewer.userId, (requirement) =>
          userHasAccessTo(viewer.role, viewer.staffRoles, requirement),
        ),
      );
    },
  };
}

import { domainEventLabel } from "@/lib/admin/domain-event-labels";
import {
  ALL_LIVE_DOMAIN_EVENT_TYPES,
  BID_ADMIN_COMPANIES,
  eventNamespacesHiddenFrom,
} from "@auction/types";

export type AuditActionOption = { value: string; label: string };

const HIDDEN_NAMESPACES = new Set(eventNamespacesHiddenFrom(BID_ADMIN_COMPANIES));

/**
 * Every event type Bid admin can show (the other company's are never listed by the API), as options for the log's action filter, sorted by what
 * staff read. Built on the server and passed down, so the event catalogue stays out of the
 * client bundle.
 */
export function auditActionOptions(): AuditActionOption[] {
  return [...new Set<string>(ALL_LIVE_DOMAIN_EVENT_TYPES)]
    .filter((type) => !HIDDEN_NAMESPACES.has(type.split(".", 1)[0] ?? ""))
    .map((value) => ({ value, label: domainEventLabel(value) }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value));
}

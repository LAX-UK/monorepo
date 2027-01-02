import { accountingDocument, domainEvent } from "@auction/db/schema";
import {
  ACCOUNTING_ORGANISATIONS,
  type AccountingOrganisation,
  type PerRecordEventNamespace,
  eventNamespacesHiddenFrom,
} from "@auction/types";
import { type SQL, and, inArray, not, sql } from "drizzle-orm";
import { startsWithPattern } from "./like-pattern.js";

type HiddenRecords = (hidden: AccountingOrganisation[]) => SQL;

const inNamespace = (namespace: string): SQL =>
  sql`${domainEvent.eventType} like ${startsWithPattern(`${namespace}.`)}`;

/** How to tell, for each shared namespace, that a stored event's record is a hidden company's. */
const HIDDEN_RECORDS: Readonly<Record<PerRecordEventNamespace, HiddenRecords>> = {
  accounting_document: (hidden) => sql`exists (
    select 1 from ${accountingDocument}
    where ${accountingDocument.id}::text = ${domainEvent.aggregateId}
      and ${inArray(accountingDocument.legalEntity, hidden)}
  )`,
  // A disconnect carries only the organisation id; its company is on the connect event.
  books_connection: (hidden) => sql`${domainEvent.aggregateId} in (
    select connected.aggregate_id from ${domainEvent} as connected
    where connected.event_type = 'books_connection.connected'
      and ${inArray(sql`connected.payload->>'legalEntity'`, hidden)}
  )`,
};

/**
 * The `domain_events` rows a viewer limited to `companies` may read: their own company's and the
 * shared ones. Applied in the query, so counts and pages never include another company's events.
 */
export function domainEventCompanyScope(
  companies: readonly AccountingOrganisation[],
): SQL | undefined {
  const hidden = ACCOUNTING_ORGANISATIONS.filter((company) => !companies.includes(company));
  if (hidden.length === 0) return undefined;
  return and(
    ...eventNamespacesHiddenFrom(companies).map((namespace) => not(inNamespace(namespace))),
    ...Object.entries(HIDDEN_RECORDS).map(
      ([namespace, isHidden]) => sql`not (${inNamespace(namespace)} and ${isHidden(hidden)})`,
    ),
  );
}

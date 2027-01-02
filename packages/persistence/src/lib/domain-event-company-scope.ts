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

/** The company on an organisation's latest connect event. */
const latestConnectedCompany = sql`(
  select connected.payload->>'legalEntity' from ${domainEvent} as connected
  where connected.event_type = 'books_connection.connected'
    and connected.aggregate_id = ${domainEvent.aggregateId}
  order by connected.id desc
  limit 1
)`;

/** How to tell, for each shared namespace, that a stored event's record is a hidden company's. */
const HIDDEN_RECORDS: Readonly<Record<PerRecordEventNamespace, HiddenRecords>> = {
  accounting_document: (hidden) => sql`${domainEvent.aggregateId} in (
    select ${accountingDocument.id}::text from ${accountingDocument}
    where ${inArray(accountingDocument.legalEntity, hidden)}
  )`,
  // The event's own company; older disconnects carry none. No company known means not hidden.
  books_connection: (hidden) => {
    const company = sql`coalesce(${domainEvent.payload}->>'legalEntity', ${latestConnectedCompany})`;
    return sql`coalesce(${inArray(company, hidden)}, false)`;
  },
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

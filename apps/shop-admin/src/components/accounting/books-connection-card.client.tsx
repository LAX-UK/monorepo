"use client";

import type { BooksCardModel } from "@/server/domain/books-connection-card.vm";
import { BOOKS_CARD_TITLE } from "@/server/domain/books-connection-card.vm";
import { Notice, Section, StatusBadge } from "@auction/staff-ui";

/**
 * London Art Exchange Ltd's Books connection, read only: which state it is in and where Bid admin
 * manages it. LAX Admin has no connect flow, so there is nothing to press.
 */
export function BooksConnectionCard({ model }: { model: BooksCardModel }) {
  if (model.kind === "unavailable") {
    return (
      <Notice tone="warning" title="Books connection unavailable">
        {model.message}
      </Notice>
    );
  }
  return (
    <Section
      title={BOOKS_CARD_TITLE}
      description="The Zoho Books organisation documents are sent to, and whether LAX can still reach it."
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-staff text-staff-sm font-semibold text-staff-fg">
            {model.legalName}
          </h3>
          <StatusBadge tone={model.badge.tone}>{model.badge.label}</StatusBadge>
        </div>
        <p className="text-staff-sm text-staff-muted">{model.line}</p>
        {model.managedIn ? (
          <p className="text-staff-sm text-staff-muted">{model.managedIn}</p>
        ) : null}
      </div>
    </Section>
  );
}

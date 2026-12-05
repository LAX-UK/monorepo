"use client";

import { TONE_CLASS, withWholeMoments } from "@/components/admin/sales/sale-state-line";
import { useSaleAtgActions } from "@/components/admin/sales/use-sale-atg-actions";
import type { SaleAtgCardModel, SaleAtgCardRow } from "@/lib/admin/sales/sale-atg-card.vm";
import {
  KeyValueList,
  Section,
  StaffButton,
  type StaffLinkComponent,
  StaffStatusBadge,
} from "@auction/staff-ui";
import { ExternalLink } from "lucide-react";
import Link from "next/link";

const NextLink: StaffLinkComponent = Link;

function RowValue({ row, canManageAtg }: { row: SaleAtgCardRow; canManageAtg: boolean }) {
  const text = <span className={TONE_CLASS[row.tone]}>{withWholeMoments(row.value)}</span>;
  // The ATG tab is for staff who manage ATG; for everyone else the same words are plain text.
  if (!row.href || !canManageAtg) return text;
  return (
    <NextLink
      href={row.href}
      className="staff-focus rounded-staff-xs underline underline-offset-2 hover:no-underline"
    >
      {text}
    </NextLink>
  );
}

/**
 * How a sale stands on ATG, at the top of its Overview: the state staff see, what ATG holds and
 * when LAX last checked. Everyone who can open the sale reads the facts and the link to the sale
 * on LAX Auctions; the ATG actions are for staff who manage ATG, the capability the ATG routes
 * check, and are left out for everyone else.
 */
export function SaleAtgCard({
  saleId,
  saleTitle,
  model,
  canManageAtg,
}: {
  saleId: string;
  saleTitle: string;
  model: SaleAtgCardModel;
  canManageAtg: boolean;
}) {
  const actions = useSaleAtgActions();
  const { atg, publicUrl } = model;
  const target = atg ? { id: saleId, title: saleTitle, atg } : null;

  return (
    <>
      <Section title={model.title}>
        <KeyValueList
          items={[
            { label: "State", value: <StaffStatusBadge status={model.status} /> },
            ...model.rows.map((row) => ({
              label: row.label,
              value: <RowValue row={row} canManageAtg={canManageAtg} />,
            })),
          ]}
        />
        {model.note ? <p className="mt-3 text-staff-sm text-staff-muted">{model.note}</p> : null}
        {publicUrl || canManageAtg ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {publicUrl ? (
              <StaffButton
                asChild
                variant="secondary"
                size="sm"
                icon={<ExternalLink aria-hidden />}
              >
                <a href={publicUrl} target="_blank" rel="noopener noreferrer">
                  Open on LAX Auctions
                </a>
              </StaffButton>
            ) : null}
            {canManageAtg ? (
              <StaffButton asChild variant="secondary" size="sm">
                <NextLink href={model.atgTabHref}>Open ATG sync</NextLink>
              </StaffButton>
            ) : null}
            {canManageAtg && target?.atg.checkable ? (
              <StaffButton variant="secondary" size="sm" onClick={() => void actions.check(target)}>
                Check ATG now
              </StaffButton>
            ) : null}
            {canManageAtg && target?.atg.closable ? (
              <StaffButton variant="secondary" size="sm" onClick={() => actions.close(target)}>
                Close on ATG
              </StaffButton>
            ) : null}
          </div>
        ) : null}
      </Section>
      {actions.dialogs}
    </>
  );
}

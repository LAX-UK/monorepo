import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Link } from "@react-email/components";
import { Button } from "../components/Button.js";
import { FactCard } from "../components/FactCard.js";
import { Layout } from "../components/Layout.js";
import { MomentValue } from "../components/MomentValue.js";
import { TextBlock } from "../components/TextBlock.js";
import { ZoneNoteLine } from "../components/ZoneNoteLine.js";
import { darkClass } from "../components/dark-mode.js";
import type { TemplateVarsByName } from "../types.js";

type Vars = TemplateVarsByName["payment-invoice"];

export const subject = (vars: Vars) => `Payment due for ${vars.lot.title}`;

/** The ways to pay, from what the Pay page would offer for this total; empty when unknown. */
function howToPay(payWith: Vars["payWith"]): string | null {
  if (!payWith) return null;
  const checked = payWith.checkedFirst
    ? " High-value payments are checked by our finance team first."
    : "";
  if (payWith.card && payWith.bankTransfer) {
    return `Pay by card (Visa, Mastercard, Amex) or UK bank transfer.${checked}`;
  }
  if (payWith.bankTransfer) return `Pay by UK bank transfer.${checked}`;
  if (payWith.card) return `Pay by card (Visa, Mastercard, Amex).${checked}`;
  return null;
}

function BillTo({
  billTo,
  addBillingAddressUrl,
}: {
  billTo: NonNullable<Vars["billTo"]>;
  addBillingAddressUrl: Vars["addBillingAddressUrl"];
}) {
  return (
    <>
      {billTo.billToName ? (
        <>
          {billTo.billToName}
          <br />
        </>
      ) : null}
      {billTo.addressLines.map((line, index) => (
        <span key={`${index}-${line.slice(0, 24)}`}>
          {line}
          <br />
        </span>
      ))}
      {billTo.vatLine}
      {billTo.addressLines.length === 0 && addBillingAddressUrl ? (
        <span
          className={darkClass("muted")}
          style={{ color: COLORS.textMuted, fontFamily: FONT_STACK_BODY }}
        >
          No billing address yet.{" "}
          <Link href={addBillingAddressUrl} style={{ color: COLORS.link }}>
            Add a billing address
          </Link>{" "}
          so it appears on your invoice.
        </span>
      ) : null}
    </>
  );
}

export default function PaymentInvoiceEmail(vars: Vars) {
  const { userName, viewer, invoiceNumber, lot, total, invoiceUrl, billTo, due } = vars;
  const payer = viewer === "payer";
  const how = payer ? howToPay(vars.payWith) : null;
  const payerName = vars.accountName || "Your account";
  return (
    <Layout
      category="finance"
      eyebrow={payer ? "Payment due" : "Your purchase"}
      preview={
        payer
          ? `Payment of ${total} is due${due ? ` by ${due.official}` : ""}.`
          : `${payerName} is paying for ${lot.title}.`
      }
      title={
        payer
          ? invoiceNumber
            ? "Your invoice is ready"
            : "Payment is due"
          : `${payerName} is paying for your purchase`
      }
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        {payer
          ? "Here is what is due for this lot."
          : "We're letting you know because you won this lot."}
      </TextBlock>
      <FactCard
        rows={[
          ...(payer && billTo
            ? [
                {
                  label: "Bill to",
                  value: (
                    <BillTo billTo={billTo} addBillingAddressUrl={vars.addBillingAddressUrl} />
                  ),
                },
                ...(billTo.poReference
                  ? [{ label: "PO reference", value: billTo.poReference }]
                  : []),
              ]
            : []),
          ...(payer && invoiceNumber
            ? [{ label: "Invoice", value: invoiceNumber, mono: true }]
            : []),
          { label: "Due by", value: due ? <MomentValue moment={due} /> : null },
        ]}
      />
      <ZoneNoteLine note={vars.zoneNote} />
      <FactCard
        rows={[
          { label: "Lot", value: lot.title },
          ...lot.lines.map((line, index) => ({
            // Lines may share a label (two VAT lines), so the key carries the position.
            id: `${index}-${line.label}`,
            label: line.label,
            value: line.amount,
          })),
        ]}
      />
      <FactCard rows={[{ label: payer ? "Total to pay" : "Total", value: total }]} />
      {how ? <TextBlock>{how}</TextBlock> : null}
      <Button href={invoiceUrl}>{payer ? "View invoice and pay" : "View purchase"}</Button>
    </Layout>
  );
}

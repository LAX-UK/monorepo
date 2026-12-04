import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Link } from "@react-email/components";
import { Button } from "../components/Button.js";
import { FactCard } from "../components/FactCard.js";
import { Layout } from "../components/Layout.js";
import { MomentValue } from "../components/MomentValue.js";
import { TextBlock } from "../components/TextBlock.js";
import { ZoneNoteLine } from "../components/ZoneNoteLine.js";
import type { TemplateVarsByName } from "../types.js";

type Vars = TemplateVarsByName["payment-invoice"];

export const subject = (vars: Vars) => {
  const [first] = vars.lots;
  if (!first) return "Payment due";
  return vars.lots.length === 1 ? `Payment due for ${first.title}` : "Payment due for your lots";
};

/** How the buyer can pay; the purchase page offers exactly these two. */
const HOW_TO_PAY = "Pay by card (Visa, Mastercard, Amex) or UK bank transfer.";

function BillTo({ billTo, addBillingAddressUrl }: Pick<Vars, "billTo" | "addBillingAddressUrl">) {
  const hasAddress = billTo.addressLines.length > 0;
  return (
    <>
      {billTo.billToName ? (
        <>
          {billTo.billToName}
          <br />
        </>
      ) : null}
      {billTo.addressLines.map((line, i) => (
        <span key={`${i}-${line.slice(0, 24)}`}>
          {line}
          <br />
        </span>
      ))}
      {billTo.vatLine ? <>{billTo.vatLine}</> : null}
      {hasAddress ? null : (
        <span style={{ color: COLORS.textMuted, fontFamily: FONT_STACK_BODY }}>
          No billing address yet.{" "}
          <Link href={addBillingAddressUrl} style={{ color: COLORS.link }}>
            Add a billing address
          </Link>{" "}
          so it appears on your invoice.
        </span>
      )}
    </>
  );
}

export default function PaymentInvoiceEmail(vars: Vars) {
  const { userName, invoiceNumber, lots, total, invoiceUrl, billTo, due, dueDate, zoneNote } = vars;
  const several = lots.length > 1;
  return (
    <Layout
      category="finance"
      eyebrow="Payment due"
      preview={`Payment of ${total} is due${due ? ` by ${due.official}` : ""}.`}
      title="Payment due"
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        {several ? `Your invoice for ${lots.length} lots is ready.` : "Your invoice is ready."} The
        total is {total}.
      </TextBlock>
      <FactCard
        rows={[
          {
            label: "Bill to",
            value: <BillTo billTo={billTo} addBillingAddressUrl={vars.addBillingAddressUrl} />,
          },
          ...(billTo.poReference ? [{ label: "PO reference", value: billTo.poReference }] : []),
          ...(invoiceNumber ? [{ label: "Invoice", value: invoiceNumber, mono: true }] : []),
          {
            label: "Due by",
            value: due ? <MomentValue moment={due} /> : (dueDate ?? null),
          },
        ]}
      />
      <ZoneNoteLine note={zoneNote} />
      {lots.map((lot) => (
        <FactCard
          key={lot.title}
          rows={[
            { label: "Lot", value: lot.title },
            ...lot.lines.map((line) => ({ label: line.label, value: line.amount })),
          ]}
        />
      ))}
      <FactCard rows={[{ label: "Total to pay", value: total }]} />
      <TextBlock>{HOW_TO_PAY}</TextBlock>
      <Button href={invoiceUrl}>View invoice and pay</Button>
    </Layout>
  );
}

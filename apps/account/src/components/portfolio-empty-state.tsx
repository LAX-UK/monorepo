import { EMPTY_STATE } from "@/components/account-ui";
import type { AccountProductVm } from "@/server/domain/account-products.vm";
import type { PortfolioEmptyState as EmptyStateKind } from "@auction/lax-ecosystem";
import { ButtonLink, EmptyState } from "@auction/ui/lax";
import { ProductText } from "./product-name";

export const NO_DOCUMENTS_NOTE =
  "Invoices appear here once a sale is invoiced. Certificates and other documents appear when the seller or LAX adds them.";

/**
 * Explains an empty or thin portfolio. A new collector is pointed at each product, someone who
 * only owes payment is led to pay, and someone with works but no documents is told what is
 * coming. Only the first two replace the holdings list; the third sits above it.
 */
export function PortfolioEmptyState({
  kind,
  products,
  payHref,
  offeredNames,
}: {
  kind: EmptyStateKind;
  products: AccountProductVm[];
  payHref: string | null;
  /** The products offered in this environment, as a phrase: "LAX Bid and LAX Shop". */
  offeredNames: string;
}) {
  if (kind === "new_collector") {
    return (
      <EmptyState
        illustration="frame"
        className={EMPTY_STATE}
        headingLevel="h2"
        title={
          <ProductText text={`Works you buy on ${offeredNames} appear here`} weight="inherit" />
        }
        description="Once you have bought or consigned a work, you'll see it here with what you paid and its documents."
        actions={
          products.length > 0 ? (
            <>
              {products.map((product) => (
                <ButtonLink key={product.id} href={product.href} variant="secondary">
                  Open {product.name}
                </ButtonLink>
              ))}
            </>
          ) : undefined
        }
      />
    );
  }
  if (kind === "only_awaiting_payment") {
    return (
      <EmptyState
        illustration="ledger"
        className={EMPTY_STATE}
        headingLevel="h2"
        title="Pay to add your works to your portfolio"
        description="Your purchases are waiting for payment. Once they are paid, they appear here with their documents."
        actions={
          payHref ? (
            <ButtonLink href={payHref} variant="primary">
              Pay now
            </ButtonLink>
          ) : undefined
        }
      />
    );
  }
  return (
    <p className="rounded-lax-card border border-border-hairline bg-surface-container-low px-4 py-3 text-sm text-on-surface-variant sm:px-6">
      {NO_DOCUMENTS_NOTE}
    </p>
  );
}

import type { AccountProductVm } from "@/server/domain/account-products.vm";
import { ButtonLink, EmptyState } from "@auction/ui/lax";
import { EMPTY_STATE } from "./account-ui";
import { ProductText } from "./product-name";

/** Home for someone with no works yet: where to start, with the three products as the actions. */
export function HomeNewPerson({
  products,
  offeredNames,
}: {
  products: AccountProductVm[];
  /** The products offered in this environment, as a phrase: "lax bid and lax shop". */
  offeredNames: string;
}) {
  return (
    <EmptyState
      illustration="easel"
      className={EMPTY_STATE}
      headingLevel="h2"
      title="Start your collection"
      description={
        <ProductText
          text={`Works you buy on ${offeredNames} appear here, with what you paid and their documents.`}
        />
      }
      actions={
        products.length > 0 ? (
          <>
            {products.map((product) => (
              <ButtonLink key={product.id} href={product.href} variant="secondary">
                {`Open ${product.name}`}
              </ButtonLink>
            ))}
          </>
        ) : undefined
      }
    />
  );
}

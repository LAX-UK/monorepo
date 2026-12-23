"use client";

import { salePath } from "@/lib/seo/url";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { EmptyState } from "@auction/ui/lax/empty-state";
import Link from "next/link";

type Props = {
  /** The lot's sale; this state is only reached for a lot that belongs to one. */
  saleId: string;
};

/** Drawn in place of the lot when its sale did not load: the lot is still in the sale. */
export function LotSaleUnavailable({ saleId }: Props) {
  // The sale's title did not load either; the sale route redirects to its canonical slug.
  const saleHref = salePath({ id: saleId, title: "sale" });
  return (
    <EmptyState
      layout="page"
      variant="error"
      illustration="askew"
      title="We couldn't load this sale"
      description="This lot is still in the sale, but its details didn't load. Try again in a moment, or open the sale."
      actions={
        <>
          <Button variant="primary" onClick={() => window.location.reload()}>
            Try again
          </Button>
          <ButtonLink Link={Link} variant="secondary" href={saleHref}>
            View the sale
          </ButtonLink>
        </>
      }
    />
  );
}

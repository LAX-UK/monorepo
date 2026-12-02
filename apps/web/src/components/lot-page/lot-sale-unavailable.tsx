"use client";

import { salePath } from "@/lib/seo/url";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { EmptyState } from "@auction/ui/lax/empty-state";
import Link from "next/link";

type Props = {
  saleId?: string | null;
  saleTitle?: string | null;
};

/** Drawn in place of the lot when its sale did not load: the lot is still in the sale. */
export function LotSaleUnavailable({ saleId, saleTitle }: Props) {
  const saleHref = saleId ? salePath({ id: saleId, title: saleTitle ?? "sale" }) : "/sales";
  return (
    <EmptyState
      layout="page"
      variant="error"
      illustration="askew"
      title="We couldn't load this sale"
      description="The lot is still in the sale; its sale details did not load. Try again in a moment, or open the sale."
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

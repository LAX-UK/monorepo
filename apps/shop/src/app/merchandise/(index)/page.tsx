import { fetchPublicMerchandiseProducts } from "@/lib/shop-api.server";
import { isShopMerchandiseEnabled } from "@/lib/shop-runtime-flags";
import { formatGbpPence } from "@auction/shop-portal/vm";
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ShopMerchandisePage() {
  if (!isShopMerchandiseEnabled()) {
    notFound();
  }

  const catalogue = await fetchPublicMerchandiseProducts();

  return (
    <main id={MAIN_ID} tabIndex={-1}>
      <h1>Merchandise</h1>
      {catalogue.items.length === 0 ? (
        <p>Merchandise from lax will appear here when catalogue data is available.</p>
      ) : (
        <ul>
          {catalogue.items.map((item) => (
            <li key={item.slug}>
              <Link href={`/merchandise/${item.slug}`}>{item.title}</Link>
              <span>{formatGbpPence(item.fromPricePence)}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

import { ShopInlineLink } from "@/components/shop-inline-link";
import type { HomeTrustVm } from "@/lib/home/home-trust";

/**
 * Four plain text columns under the first screen, divided by hairlines: delivery, collection,
 * changing your mind and a person to ask. Phones show one line in their place.
 */
export function HomeTrustStrip({ trust }: { trust: HomeTrustVm }) {
  return (
    <section className="shop-home-trust" aria-label="Buying from lax shop">
      <ul className="shop-home-trust__list">
        {trust.columns.map((column) => (
          <li key={column.id} className="shop-home-trust__item">
            <p className="shop-home-trust__title">{column.title}</p>
            {column.href ? (
              <ShopInlineLink href={column.href} className="shop-home-trust__line">
                {column.line}
              </ShopInlineLink>
            ) : (
              <p className="shop-home-trust__line">{column.line}</p>
            )}
          </li>
        ))}
      </ul>
      <p className="shop-home-trust__phone">
        {trust.phone.text} ·{" "}
        <ShopInlineLink href={trust.phone.link.href}>{trust.phone.link.label}</ShopInlineLink>
      </p>
    </section>
  );
}

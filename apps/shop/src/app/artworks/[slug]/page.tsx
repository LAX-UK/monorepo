import "@auction/marketing-ui/artwork-viewer.css";
import { ArtworkAboutWork } from "@/components/artwork/artwork-about-work";
import { ArtworkArtistSummary } from "@/components/artwork/artwork-artist-summary";
import { ArtworkBuyBox } from "@/components/artwork/artwork-buy-box.client";
import { ArtworkBuyColumn, ArtworkPriceBlock } from "@/components/artwork/artwork-buy-column";
import { ArtworkEditionFacts } from "@/components/artwork/artwork-edition-facts";
import { ArtworkFramingProvider } from "@/components/artwork/artwork-framing-context.client";
import { ArtworkGallery } from "@/components/artwork/artwork-gallery.client";
import { ArtworkMoreAbout } from "@/components/artwork/artwork-more-about.client";
import { ArtworkMoreBy } from "@/components/artwork/artwork-more-by";
import { ArtworkUnavailablePanel } from "@/components/artwork/artwork-unavailable-panel";
import { ShopGalleryTeamBand } from "@/components/gallery-team/shop-gallery-team-band";
import { ShopJsonLd } from "@/components/seo/shop-json-ld";
import { ShopCommercePageShell } from "@/components/shop-commerce-page-shell";
import { SHOP_POLICY_PATHS, type ShopPolicySlug } from "@/content/policies/shop-policy-status";
import { presentArtworkFraming } from "@/lib/artwork/artwork-framing.vm";
import { buildArtworkProductPage } from "@/lib/artwork/artwork-product-page.vm";
import { loadCheckoutDeliveryTimes } from "@/lib/checkout/checkout-delivery.server";
import { DELIVERY_GLANCE_ID } from "@/lib/delivery/delivery-glance";
import {
  loadShopArtBaseUrl,
  loadShopStorefrontBaseUrl,
} from "@/lib/ecosystem/product-directory.server";
import { buildGalleryTeam } from "@/lib/gallery-team/gallery-team.vm";
import { resolveOriginalArtworkUrl } from "@/lib/original-artwork-url.server";
import { loadLinkableShopPolicies } from "@/lib/policies/shop-policy-publication.server";
import {
  isArtworkPurchasable,
  resolveArtworkUnavailableReason,
} from "@/lib/presenters/artwork-commerce.presenter";
import { presentDeliveryLine } from "@/lib/presenters/delivery-estimate.presenter";
import { artworkProductJsonLd } from "@/lib/seo/artwork-structured-data";
import {
  fetchPublicArtistBySlug,
  fetchPublicArtworkBySlug,
  fetchPublicArtworks,
  fetchPublicEditionFraming,
} from "@/lib/shop-api.server";
import { fetchArtworkInterestStatus } from "@/lib/shop-artwork-interest.server";
import { fetchShopBasket } from "@/lib/shop-commerce.server";
import { shopPageTitle } from "@/lib/shop-page-title";
import { isShopFramingEnabled } from "@/lib/shop-runtime-flags";
import { shopStorefrontLoginHref } from "@/lib/shop-viewer-state";
import { loadShopViewerState } from "@/lib/shop-viewer-state.server";
import { MarketingDetailShell } from "@auction/marketing-ui";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import type { ReactNode } from "react";

/** The framing choice shared by the picture and the buy box; nothing around an edition without one. */
function FramingScope({
  framing,
  children,
}: {
  framing: ReturnType<typeof presentArtworkFraming>;
  children: ReactNode;
}) {
  return framing.kind === "choose" ? (
    <ArtworkFramingProvider vm={framing}>{children}</ArtworkFramingProvider>
  ) : (
    children
  );
}

type ArtworkPageProps = {
  params: Promise<{ slug: string }>;
};

/** Enough of the artist's editions to fill "More by {artist}" after leaving this one out. */
const ARTIST_EDITIONS_FETCH = 9;

export async function generateMetadata({ params }: ArtworkPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const artwork = await fetchPublicArtworkBySlug(slug);
    if (!artwork) {
      return { title: shopPageTitle("Artwork not found"), robots: { index: false, follow: false } };
    }
    const description =
      artwork.description ?? `${artwork.title} by ${artwork.artistName} at lax shop.`;
    return {
      title: shopPageTitle(artwork.title),
      description,
      alternates: { canonical: `/artworks/${encodeURIComponent(slug)}` },
      openGraph: {
        type: "article",
        title: artwork.title,
        description,
        ...(artwork.imageUrl ? { images: [{ url: artwork.imageUrl, alt: artwork.title }] } : {}),
      },
    };
  } catch {
    return { title: shopPageTitle("Artwork"), robots: { index: false, follow: false } };
  }
}

function policyHref(linkable: readonly ShopPolicySlug[], slug: ShopPolicySlug): string | null {
  return linkable.includes(slug) ? SHOP_POLICY_PATHS[slug] : null;
}

export default async function ArtworkDetailPage({ params }: ArtworkPageProps) {
  const { slug } = await params;
  const [artwork, viewer, basketResult] = await Promise.all([
    fetchPublicArtworkBySlug(slug),
    loadShopViewerState(),
    fetchShopBasket(),
  ]);
  if (!artwork) {
    const originalOnArt = await resolveOriginalArtworkUrl(slug);
    if (originalOnArt) permanentRedirect(originalOnArt);
    notFound();
  }
  const basketLine =
    basketResult.status === "ok"
      ? basketResult.data.lines.find((line) => line.artworkSlug === slug)
      : undefined;
  const purchasable = isArtworkPurchasable(artwork);
  const unavailableReason = resolveArtworkUnavailableReason(artwork);
  const [artistList, artistDetail, interestRead] = await Promise.all([
    fetchPublicArtworks({ artistSlug: artwork.artistSlug, limit: ARTIST_EDITIONS_FETCH }).catch(
      () => null,
    ),
    fetchPublicArtistBySlug(artwork.artistSlug).catch(() => null),
    viewer.kind === "authenticated" && unavailableReason === "edition_sold_out"
      ? fetchArtworkInterestStatus(slug)
      : Promise.resolve({ status: "guest" as const }),
  ]);
  const vm = buildArtworkProductPage({
    artwork,
    artistEditions: artistList?.items ?? [],
    artistEditionCount: artistList?.totalCount,
    artistDetail,
    artBaseUrl: loadShopArtBaseUrl(),
  });
  const now = new Date();
  const deliveryTimes = loadCheckoutDeliveryTimes();
  const deliveryLine = presentDeliveryLine({ now, times: deliveryTimes });
  // Framing is a separate read and an addition: with the flag off, or on any failure, the page is
  // exactly what it was.
  const framing =
    purchasable && vm.purchase && artwork.printPricePence !== null && isShopFramingEnabled()
      ? presentArtworkFraming({
          framing: await fetchPublicEditionFraming(slug),
          printPricePence: artwork.printPricePence,
          now,
          times: deliveryTimes,
        })
      : ({ kind: "none" } as const);
  const linkablePolicies = loadLinkableShopPolicies();
  const deliveryPolicyHref = policyHref(linkablePolicies, "delivery");
  const outsideUkHref = deliveryPolicyHref ? `${deliveryPolicyHref}#${DELIVERY_GLANCE_ID}` : null;
  const returnTo = `/artworks/${encodeURIComponent(artwork.slug)}`;
  const primaryImageUrl = vm.gallery.images[0]?.url ?? null;

  return (
    <MarketingDetailShell shellClassName="shop-page shop-page--detail shop-page--edition">
      <ShopJsonLd data={artworkProductJsonLd(artwork, loadShopStorefrontBaseUrl())} />
      <ShopCommercePageShell
        header={{
          title: vm.title,
          suppressTitle: true,
          breadcrumbs: [
            { label: "Shop", href: "/" },
            { label: "Editions", href: "/artworks" },
            { label: vm.title },
          ],
        }}
        contentClassName="shop-detail-route"
      >
        <article className="shop-edition">
          <FramingScope framing={framing}>
            <div className="shop-edition__stage">
              <ArtworkGallery
                title={vm.title}
                gallery={vm.gallery}
                caption={{
                  artist: vm.artistName,
                  year: vm.year,
                  material: vm.material,
                  size: vm.sizeText,
                }}
              />
            </div>

            <div className="shop-edition__buy">
              <ArtworkBuyColumn vm={vm}>
                {purchasable && vm.purchase ? (
                  <ArtworkBuyBox
                    slug={vm.slug}
                    title={vm.title}
                    artistName={vm.artistName}
                    imageUrl={primaryImageUrl}
                    purchase={vm.purchase}
                    inBasket={Boolean(basketLine)}
                    basketLineId={basketLine?.lineId ?? null}
                    signInHref={shopStorefrontLoginHref(returnTo)}
                    deliveryLine={deliveryLine}
                    deliveryHref={policyHref(linkablePolicies, "delivery")}
                    editionLine={vm.basketLine}
                    outsideUkHref={outsideUkHref}
                    returnsHref={policyHref(linkablePolicies, "returns")}
                    framing={
                      framing.kind === "framed_by_artist" || framing.kind === "unavailable"
                        ? framing
                        : null
                    }
                  />
                ) : unavailableReason ? (
                  <div className="shop-buy shop-buy--sold-out">
                    {vm.purchase ? (
                      <ArtworkPriceBlock
                        priceLabel={vm.purchase.priceLabel}
                        vatNote={vm.purchase.vatNote}
                      />
                    ) : null}
                    <ArtworkUnavailablePanel
                      viewer={viewer}
                      artworkSlug={artwork.slug}
                      reason={unavailableReason}
                      interestRead={interestRead}
                    />
                  </div>
                ) : null}
              </ArtworkBuyColumn>
            </div>
          </FramingScope>

          <div className="shop-edition__details">
            {vm.facts ? <ArtworkEditionFacts facts={vm.facts} /> : null}
            {vm.facts?.statement || vm.about.description || vm.about.rows.length > 0 ? (
              <ArtworkMoreAbout statement={vm.facts?.statement}>
                <ArtworkAboutWork about={vm.about} />
              </ArtworkMoreAbout>
            ) : null}
          </div>
        </article>

        <ArtworkArtistSummary artist={vm.artist} />

        {vm.moreBy ? <ArtworkMoreBy moreBy={vm.moreBy} /> : null}

        <ShopGalleryTeamBand team={buildGalleryTeam({ context: "edition" })} />
      </ShopCommercePageShell>
    </MarketingDetailShell>
  );
}

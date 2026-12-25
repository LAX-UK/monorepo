"use client";

import { getLotCatalogueProfile } from "@/lib/admin/lot-catalogue";
import { salePremiumTermsFor } from "@/lib/admin/lot-catalogue/lot-premium-field";
import type { AdminLotFormValues } from "@/lib/forms/schemas/admin-lot-form";
import type { ArtistProfile, CategoryNode, Sale } from "@auction/types";
import type { ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import { CatalogueBiddingSection } from "./catalogue/catalogue-bidding-section";
import { CatalogueDetailsSection } from "./catalogue/catalogue-details-section";
import { CatalogueImagesSection } from "./catalogue/catalogue-images-section";
import { CataloguePricingSection } from "./catalogue/catalogue-pricing-section";
import { CatalogueScheduleSection } from "./catalogue/catalogue-schedule-section";
import { LotTypeSummaryBanner } from "./catalogue/lot-type-summary-banner";

type Props = {
  form: UseFormReturn<AdminLotFormValues>;
  categories: CategoryNode[];
  artists: ArtistProfile[];
  sales: (Pick<
    Sale,
    "id" | "title" | "status" | "deliveryMode" | "startTime" | "endTime" | "timeZone"
  > &
    Partial<Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers">>)[];
  showArtistField?: boolean;
  onEditLotType?: () => void;
  /** The "Bid ceiling" field shown in the Bidding section of an existing lot. */
  bidCeiling?: ReactNode;
};

export function LotCatalogueStep({
  form,
  categories,
  artists,
  sales,
  showArtistField = true,
  onEditLotType,
  bidCeiling,
}: Props) {
  const auctionType = form.watch("auctionType");
  const profile = getLotCatalogueProfile(auctionType);
  const saleId = form.watch("saleId");
  const salePremium = salePremiumTermsFor(sales.find((s) => s.id === saleId));

  return (
    <div className="flex flex-col gap-6">
      {onEditLotType ? (
        <LotTypeSummaryBanner profile={profile} onEditLotType={onEditLotType} />
      ) : null}
      <CataloguePricingSection form={form} fields={profile.fields} salePremium={salePremium} />
      <CatalogueBiddingSection form={form} fields={profile.fields} bidCeiling={bidCeiling} />
      <CatalogueScheduleSection form={form} fields={profile.fields} sales={sales} />
      <CatalogueDetailsSection
        form={form}
        categories={categories}
        artists={artists}
        showArtistField={showArtistField}
        fields={profile.fields}
      />
      <CatalogueImagesSection form={form} fields={profile.fields} />
    </div>
  );
}

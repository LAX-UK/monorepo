"use client";

import { AdminLotForm } from "@/components/admin/lot-form";
import { AdminLotMarketingForm } from "@/components/admin/lot-marketing-form";
import { AdminSaleForm } from "@/components/admin/sale-form";
import { emptyAdminLotFormValues } from "@/lib/forms/schemas/admin-lot-defaults";
import { emptyAdminSaleFormValues } from "@/lib/forms/schemas/admin-sale-defaults";
import { StaffTooltipProvider } from "@auction/staff-ui";

/** When the page "loaded" the record; the screenshot script's 409 says it changed later. */
export const LOADED_UPDATED_AT = "2026-12-01T10:00:00.000Z";

const SALE_FORM = "stale-sale-form";
const LOT_FORM = "stale-lot-form";

const saleValues = {
  ...emptyAdminSaleFormValues(),
  title: "Autumn Fine Art",
  description: "Paintings, prints and works on paper.",
  deliveryMode: "online" as const,
};

const lotValues = {
  ...emptyAdminLotFormValues(),
  title: "The Winter Study",
  description: "Oil on board.",
  sellerLegalEntityId: "11111111-1111-4111-8111-111111111111",
  saleId: "22222222-2222-4222-8222-222222222222",
  categoryIds: ["33333333-3333-4333-8333-333333333333"],
  startingPrice: "100.00",
  minBidIncrement: "10.00",
};

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mx-auto flex max-w-4xl flex-col gap-4 p-4 sm:p-6">
      <h1 className="text-xl font-semibold">{title}</h1>
      {children}
    </section>
  );
}

export function StaleEditScenarios({ only }: { only?: "lot" | "sale" | "catalog" }) {
  return (
    <StaffTooltipProvider>
      {only === "catalog" ? (
        <Frame title="Edit catalogue copy">
          <AdminLotMarketingForm
            lotId="lot-1"
            marketingDetails={{ estimate: { low: "1000.00", high: "1500.00", currency: "GBP" } }}
            artists={[]}
            artistId={null}
            htmlFormId="stale-catalog-form"
            loadedUpdatedAt={LOADED_UPDATED_AT}
          />
        </Frame>
      ) : null}
      {only === undefined || only === "sale" ? (
        <Frame title="Edit sale">
          <AdminSaleForm
            saleId="sale-1"
            saleStatus="draft"
            defaultValues={saleValues}
            categories={[]}
            htmlFormId={SALE_FORM}
            loadedUpdatedAt={LOADED_UPDATED_AT}
          />
        </Frame>
      ) : null}
      {only === undefined || only === "lot" ? (
        <Frame title="Edit lot">
          <AdminLotForm
            mode="edit"
            lotId="lot-1"
            defaultValues={lotValues}
            categories={[]}
            artists={[]}
            htmlFormId={LOT_FORM}
            showArtistField={false}
            loadedUpdatedAt={LOADED_UPDATED_AT}
          />
        </Frame>
      ) : null}
    </StaffTooltipProvider>
  );
}

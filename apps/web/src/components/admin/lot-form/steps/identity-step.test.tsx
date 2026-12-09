import type { AdminLotFormValues } from "@/lib/forms/schemas/admin-lot-form";
import { lotAuctionTypes } from "@auction/types";
import type { SaleDeliveryMode } from "@auction/types";
import { render } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { LotIdentityStep } from "./identity-step";

type Option = { value: string; disabled?: boolean; description?: string };
const enumField = vi.hoisted(() => ({
  options: [] as Option[],
  description: undefined as string | undefined,
}));

vi.mock("@/components/admin/forms/staff-form-fields", () => ({
  StaffTextField: () => null,
  StaffTextAreaField: () => null,
  StaffEnumField: (props: { options: Option[]; description?: string }) => {
    enumField.options = props.options;
    enumField.description = props.description;
    return null;
  },
}));

function Harness({
  saleDeliveryMode,
  savedAuctionType = null,
}: { saleDeliveryMode: SaleDeliveryMode | null; savedAuctionType?: "buy_it_now" | null }) {
  const form = useForm<AdminLotFormValues>({
    defaultValues: { auctionType: "english" } as AdminLotFormValues,
  });
  return (
    <LotIdentityStep
      form={form}
      auctionTypeOptions={lotAuctionTypes}
      englishOnlyAuctionsLocked={false}
      saleDeliveryMode={saleDeliveryMode}
      savedAuctionType={savedAuctionType}
    />
  );
}

function disabledTypes(): string[] {
  return enumField.options.filter((o) => o.disabled).map((o) => o.value);
}

describe("LotIdentityStep lot types in a room sale", () => {
  it("disables Buy now and Dutch for a hybrid sale and gives the reason once, on the field", () => {
    render(<Harness saleDeliveryMode="hybrid" />);
    expect(disabledTypes().sort()).toEqual(["buy_it_now", "dutch"]);
    expect(enumField.description).toContain("onsite or hybrid sale");
    const dutch = enumField.options.find((o) => o.value === "dutch");
    expect(dutch?.description).not.toContain("hybrid");
  });

  it("keeps the type a lot is saved with selectable", () => {
    render(<Harness saleDeliveryMode="hybrid" savedAuctionType="buy_it_now" />);
    expect(disabledTypes()).toEqual(["dutch"]);
  });

  it("disables them for an onsite sale", () => {
    render(<Harness saleDeliveryMode="onsite" />);
    expect(disabledTypes()).toHaveLength(2);
  });

  it("leaves every type available for an online sale or no sale", () => {
    render(<Harness saleDeliveryMode="online" />);
    expect(disabledTypes()).toEqual([]);
    expect(enumField.description).not.toContain("hybrid");
    render(<Harness saleDeliveryMode={null} />);
    expect(disabledTypes()).toEqual([]);
  });
});

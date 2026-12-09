import type { AdminLotFormValues } from "@/lib/forms/schemas/admin-lot-form";
import { lotAuctionTypes } from "@auction/types";
import type { SaleDeliveryMode } from "@auction/types";
import { render } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { LotIdentityStep } from "./identity-step";

type Option = { value: string; disabled?: boolean; description?: string };
const enumOptions = vi.hoisted(() => ({ current: [] as Option[] }));

vi.mock("@/components/admin/forms/staff-form-fields", () => ({
  StaffTextField: () => null,
  StaffTextAreaField: () => null,
  StaffEnumField: (props: { options: Option[] }) => {
    enumOptions.current = props.options;
    return null;
  },
}));

function Harness({ saleDeliveryMode }: { saleDeliveryMode: SaleDeliveryMode | null }) {
  const form = useForm<AdminLotFormValues>({
    defaultValues: { auctionType: "english" } as AdminLotFormValues,
  });
  return (
    <LotIdentityStep
      form={form}
      auctionTypeOptions={lotAuctionTypes}
      englishOnlyAuctionsLocked={false}
      saleDeliveryMode={saleDeliveryMode}
    />
  );
}

function disabledTypes(): string[] {
  return enumOptions.current.filter((o) => o.disabled).map((o) => o.value);
}

describe("LotIdentityStep lot types in a room sale", () => {
  it("disables Buy now and Dutch, with the reason, for a hybrid sale", () => {
    render(<Harness saleDeliveryMode="hybrid" />);
    expect(disabledTypes().sort()).toEqual(["buy_it_now", "dutch"]);
    const dutch = enumOptions.current.find((o) => o.value === "dutch");
    expect(dutch?.description).toContain("sell at the hammer");
  });

  it("disables them for an onsite sale", () => {
    render(<Harness saleDeliveryMode="onsite" />);
    expect(disabledTypes()).toHaveLength(2);
  });

  it("leaves every type available for an online sale or no sale", () => {
    render(<Harness saleDeliveryMode="online" />);
    expect(disabledTypes()).toEqual([]);
    render(<Harness saleDeliveryMode={null} />);
    expect(disabledTypes()).toEqual([]);
  });
});

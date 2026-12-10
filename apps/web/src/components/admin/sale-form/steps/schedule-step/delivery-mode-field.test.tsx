// @vitest-environment jsdom
import type { AdminSaleFormValues } from "@/lib/forms/schemas/admin-sale-form";
import { render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { DeliveryModeField } from "./delivery-mode-field";

function Harness({ mode }: { mode: AdminSaleFormValues["deliveryMode"] }) {
  const form = useForm<AdminSaleFormValues>({
    defaultValues: { deliveryMode: mode } as Partial<AdminSaleFormValues>,
  });
  return <DeliveryModeField form={form} isDraft deliveryMode={mode} />;
}

describe("DeliveryModeField", () => {
  it("keeps the staff words and hints the public wording under the field", () => {
    render(<Harness mode="hybrid" />);
    expect(screen.getByText("Hybrid, in the room and online")).toBeTruthy();
    expect(screen.getByText("Bidders see this sale as “In the room and online”.")).toBeTruthy();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StaffDialog } from "../panels/staff-dialog.js";
import { StaffProductProvider, staffProductAccent, useStaffLayer } from "./staff-layer.js";

function Layer() {
  return <div data-testid="layer" {...useStaffLayer()} />;
}

describe("useStaffLayer", () => {
  it("marks a layer as staff UI with no product outside a shell", () => {
    render(<Layer />);
    const layer = screen.getByTestId("layer");
    expect(layer).toHaveAttribute("data-staff-ui", "");
    expect(layer).not.toHaveAttribute("data-staff-product");
  });

  it("adds the shell's product, so a portalled layer takes the product accent", () => {
    render(
      <StaffProductProvider product="bid">
        <Layer />
      </StaffProductProvider>,
    );
    expect(screen.getByTestId("layer")).toHaveAttribute("data-staff-product", "bid");
  });

  it("reaches a kit dialog portalled to the end of the body", () => {
    render(
      <StaffProductProvider product="bid">
        <StaffDialog open onOpenChange={() => {}} title="Rename lot">
          <p>Body</p>
        </StaffDialog>
      </StaffProductProvider>,
    );
    const dialog = screen.getByRole("dialog");
    const body = screen.getByText("Body").closest("[data-staff-product]");
    expect(body).toHaveAttribute("data-staff-product", "bid");
    expect(dialog).toContainElement(body as HTMLElement);
    expect(dialog.closest("[data-staff-shell]")).toBeNull();
  });
});

describe("staffProductAccent", () => {
  it("gives Bid admin the Bid accent and lax admin its own (none)", () => {
    expect(staffProductAccent("bid-admin")).toBe("bid");
    expect(staffProductAccent("lax-admin")).toBe("lax-admin");
  });
});

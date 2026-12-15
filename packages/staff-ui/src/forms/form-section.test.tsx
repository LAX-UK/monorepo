import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DangerZone, DangerZoneAction, FormActions, FormSection } from "./form-section.js";

describe("FormSection", () => {
  it("names its region by its title and holds the fields", () => {
    render(
      <FormSection title="Contact" description="Who we write to.">
        <input aria-label="Email" />
      </FormSection>,
    );
    const region = screen.getByRole("region", { name: "Contact" });
    expect(region).toContainElement(screen.getByLabelText("Email"));
    expect(screen.getByText("Who we write to.")).toBeInTheDocument();
  });

  it("omits the description line when there is none", () => {
    const { container } = render(
      <FormSection title="Contact">
        <input aria-label="Email" />
      </FormSection>,
    );
    expect(container.querySelector("p")).toBeNull();
  });

  it("gives two sections their own heading ids", () => {
    render(
      <>
        <FormSection title="One">
          <span>a</span>
        </FormSection>
        <FormSection title="Two">
          <span>b</span>
        </FormSection>
      </>,
    );
    expect(screen.getByRole("region", { name: "One" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Two" })).toBeInTheDocument();
  });
});

describe("FormActions", () => {
  it("aligns to the end, or spreads when something sits at the start", () => {
    const { container, rerender } = render(
      <FormActions>
        <button type="button">Save</button>
      </FormActions>,
    );
    expect(container.firstElementChild).toHaveClass("justify-end");
    rerender(
      <FormActions start={<button type="button">Cancel</button>}>
        <button type="button">Save</button>
      </FormActions>,
    );
    expect(container.firstElementChild).toHaveClass("justify-between");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("sticks to the foot of the window only when asked", () => {
    const { container, rerender } = render(
      <FormActions>
        <button type="button">Save</button>
      </FormActions>,
    );
    expect(container.firstElementChild).not.toHaveClass("sticky");
    rerender(
      <FormActions sticky>
        <button type="button">Save</button>
      </FormActions>,
    );
    expect(container.firstElementChild).toHaveClass("sticky");
  });
});

describe("DangerZone", () => {
  it("is a labelled region of actions, titled Danger zone by default", () => {
    render(
      <DangerZone>
        <DangerZoneAction
          title="Delete client"
          description="This cannot be undone."
          action={<button type="button">Delete</button>}
        />
      </DangerZone>,
    );
    const region = screen.getByRole("region", { name: "Danger zone" });
    expect(region).toHaveTextContent("Delete client");
    expect(region).toHaveTextContent("This cannot be undone.");
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("takes its own title", () => {
    render(
      <DangerZone title="Account">
        <span>x</span>
      </DangerZone>,
    );
    expect(screen.getByRole("region", { name: "Account" })).toBeInTheDocument();
  });
});

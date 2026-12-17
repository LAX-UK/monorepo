import { emptyAddressForm } from "@/server/domain/account-addresses.vm";
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddressForm } from "./address-form.client";

afterEach(cleanup);

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

function renderForm(onSubmit = vi.fn()) {
  return render(
    <AddressForm
      initial={emptyAddressForm("Ada Lovelace")}
      heading="Add an address"
      submitLabel="Save address"
      pending={false}
      error={null}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  );
}

describe("AddressForm country", () => {
  it("is the platform's own select, so autofill can set the country (CSW-20)", () => {
    renderForm();
    const country = screen.getByLabelText("Country") as HTMLSelectElement;
    expect(country.tagName).toBe("SELECT");
    expect(country.getAttribute("autocomplete")).toBe("country");
    expect(country.name).toBe("country");
    expect(country.value).toBe("GB");
    const first = country.querySelector("option");
    expect(first?.textContent).toBe("United Kingdom");
  });

  it("changes the region and postcode labels when the country changes", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Country"), { target: { value: "US" } });
    expect((screen.getByLabelText("Country") as HTMLSelectElement).value).toBe("US");
    expect(screen.getByLabelText("State")).toBeTruthy();
    expect(screen.getByLabelText("ZIP code")).toBeTruthy();
  });

  it("has no axe violations", async () => {
    const { container } = renderForm();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("AddressForm kit fields", () => {
  it("marks optional fields with the kit's Optional mark instead of typing it into the label", () => {
    renderForm();
    const line2 = screen.getByLabelText(/Address line 2/) as HTMLInputElement;
    expect(line2.id).toMatch(/-line2$/);
    expect(screen.getByText("Address line 2").closest("label")?.textContent).toContain("Optional");
    expect(screen.getByLabelText(/Address line 1/).getAttribute("aria-required")).toBe("true");
  });

  it("names a refusal from the issuer as an alert and shows the busy submit", () => {
    render(
      <AddressForm
        initial={emptyAddressForm("Ada")}
        heading="Add an address"
        submitLabel="Save address"
        pending
        error="That address is not allowed."
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("That address is not allowed.");
    expect(screen.getByRole("button", { name: "Saving…" }).getAttribute("aria-busy")).toBe("true");
  });
});

describe("AddressForm error summary", () => {
  it("lists every mistake in the summary and under its field, and links to the field", () => {
    const onSubmit = vi.fn();
    const { container } = renderForm(onSubmit);
    fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    expect(onSubmit).not.toHaveBeenCalled();
    const summary = screen.getByRole("alert");
    expect(summary.textContent).toContain("There is a problem");
    const line1 = screen.getByLabelText(/Address line 1/) as HTMLInputElement;
    const link = summary.querySelector(`a[href="#${line1.id}"]`);
    expect(link).not.toBeNull();
    // The same sentence is under the field itself.
    const message = link?.textContent ?? "";
    expect(
      container.querySelectorAll("form")[0]?.textContent?.split(message).length,
    ).toBeGreaterThan(2);
  });
});

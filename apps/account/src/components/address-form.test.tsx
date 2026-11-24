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

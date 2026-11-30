import { PhoneNumberField } from "@/components/forms/phone-number-field";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const value = { country: "GB", number: "12" } as const;

describe("PhoneNumberField error", () => {
  it("links the error to the number input and announces it by default", () => {
    render(
      <PhoneNumberField
        id="phone"
        defaultCountry="GB"
        value={value}
        onChange={() => {}}
        error="Enter a valid phone number"
      />,
    );
    const input = screen.getByRole("textbox", { name: "Phone number (optional)" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Enter a valid phone number");
    expect(screen.getByRole("alert")).toHaveAttribute("id", "phone-error");
  });

  it("does not announce the error itself under an error summary", () => {
    render(
      <PhoneNumberField
        id="phone"
        defaultCountry="GB"
        description="For sale-day calls"
        value={value}
        onChange={() => {}}
        error="Enter a valid phone number"
        announceError={false}
      />,
    );
    const input = screen.getByRole("textbox", { name: "Phone number (optional)" });
    expect(input).toHaveAttribute("aria-describedby", "phone-hint phone-error");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("uses the lax kit's error row when asked, still linked to the input", () => {
    const { container } = render(
      <PhoneNumberField
        id="phone"
        defaultCountry="GB"
        value={value}
        onChange={() => {}}
        error="Enter your mobile number"
        announceError={false}
        appearance="lax"
      />,
    );
    const input = screen.getByRole("textbox", { name: "Phone number (optional)" });
    expect(input).toHaveAccessibleDescription("Enter your mobile number");
    const row = container.querySelector("#phone-error");
    expect(row?.querySelector("svg")).not.toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("PhoneNumberField lax appearance", () => {
  it("uses the shared field box at 44px, like a lax TextInput", () => {
    const { container } = render(
      <PhoneNumberField
        id="phone"
        defaultCountry="GB"
        value={value}
        onChange={() => {}}
        appearance="lax"
      />,
    );
    const box = container.querySelector("input")?.parentElement?.parentElement;
    const classes = (box?.className ?? "").split(/\s+/);
    expect(classes).toContain("h-lax-control-lg");
    expect(classes).toContain("border-lax-control-edge");
    expect(classes).not.toContain("min-h-11");
  });
});

describe("PhoneNumberField text size", () => {
  it("uses 16px number text on phones, so iOS does not zoom on focus (CSW-2)", () => {
    render(<PhoneNumberField id="phone" defaultCountry="GB" value={value} onChange={() => {}} />);
    const classes = screen
      .getByRole("textbox", { name: "Phone number (optional)" })
      .className.split(/\s+/);
    expect(classes).toContain("text-base");
    expect(classes).toContain("md:text-sm");
    expect(classes).not.toContain("text-sm");
  });
});

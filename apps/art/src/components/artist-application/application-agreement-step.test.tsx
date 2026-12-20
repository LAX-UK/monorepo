// @vitest-environment jsdom
import { EMPTY_ARTIST_APPLICATION_FORM } from "@/lib/artist-application/artist-application-form";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApplicationAgreementStep } from "./application-agreement-step";

function renderStep(
  overrides: Partial<Parameters<typeof ApplicationAgreementStep>[0]> = {},
  consentToContact = false,
) {
  const props = {
    form: { ...EMPTY_ARTIST_APPLICATION_FORM, consentToContact },
    errors: {},
    onConsentChange: vi.fn(),
    onEditStep: vi.fn(),
    ...overrides,
  };
  render(<ApplicationAgreementStep {...props} />);
  return props;
}

describe("ApplicationAgreementStep", () => {
  afterEach(cleanup);

  it("asks for the one agreement on the kit checkbox, named by its label", () => {
    renderStep();
    const box = screen.getByRole("checkbox", { name: /the gallery may contact me/i });
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(box.className).toContain("rounded-lax-badge");
  });

  it("reports the choice from the box and from its label, and shows it ticked", () => {
    const { onConsentChange } = renderStep();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onConsentChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByText(/the gallery may contact me/i));
    expect(onConsentChange).toHaveBeenCalledTimes(2);
  });

  it("shows a ticked box when consent is given", () => {
    renderStep({}, true);
    expect(screen.getByRole("checkbox").getAttribute("data-state")).toBe("checked");
  });

  it("ties the error to the box so it is read with it", () => {
    renderStep({ errors: { consentToContact: "Agree to be contacted to send your application." } });
    const box = screen.getByRole("checkbox");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    const describedBy = box.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy.split(" ")[0] ?? "")?.textContent).toContain(
      "Agree to be contacted to send your application.",
    );
  });

  it("keeps the privacy notice link and the way back to each step", () => {
    const { onEditStep } = renderStep();
    expect(screen.getByRole("link", { name: "privacy notice" }).getAttribute("href")).toBe(
      "/legal/privacy",
    );
    fireEvent.click(screen.getByRole("button", { name: /change about/i }));
    expect(onEditStep).toHaveBeenCalledWith("about");
  });
});

import { AccountOnboardingForm } from "@/components/auth/account-onboarding-form";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
}));

const submitAccountOnboarding = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/services/account-onboarding.client", () => ({ submitAccountOnboarding }));

function renderForm(names: { first?: string; last?: string } = {}) {
  return render(
    <AccountOnboardingForm
      defaultFirstName={names.first ?? ""}
      defaultLastName={names.last ?? ""}
      nextPath="/dashboard"
    />,
  );
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));

describe("AccountOnboardingForm", () => {
  beforeEach(() => {
    replace.mockReset();
    submitAccountOnboarding.mockReset();
    submitAccountOnboarding.mockResolvedValue({ ok: true });
  });

  it("leaves validation to the form, not the browser", () => {
    const { container } = renderForm();
    expect(container.querySelector("form")).toHaveAttribute("novalidate");
  });

  it("shows a focused summary that links to each invalid field", async () => {
    document.title = "Finish setting up your account";
    renderForm();
    submit();

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    await waitFor(() => expect(summary).toHaveFocus());
    expect(screen.getByRole("link", { name: "First name is required" })).toHaveAttribute(
      "href",
      "#onboarding-first-name",
    );
    expect(screen.getByRole("link", { name: "Last name is required" })).toHaveAttribute(
      "href",
      "#onboarding-last-name",
    );
    expect(
      screen.getByRole("link", { name: "You must accept the Conditions of Business" }),
    ).toHaveAttribute("href", "#onboarding-accept-terms");
    expect(document.title).toBe("Error: Finish setting up your account");
    expect(submitAccountOnboarding).not.toHaveBeenCalled();
  });

  it("marks the name inputs invalid and describes them with their own error", async () => {
    renderForm();
    submit();
    await screen.findByRole("alert", { name: "There is a problem" });

    const first = screen.getByLabelText("First name");
    expect(first).toHaveAttribute("aria-invalid", "true");
    expect(first).toHaveAccessibleDescription("First name is required");
    const last = screen.getByLabelText("Last name");
    expect(last).toHaveAttribute("aria-invalid", "true");
    expect(last).toHaveAccessibleDescription("Last name is required");
    // Only the summary is announced; inline errors are read with their field.
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("wires the terms checkbox to its inline error (CSW-19)", async () => {
    renderForm({ first: "Ada", last: "Lovelace" });
    submit();
    await screen.findByRole("alert", { name: "There is a problem" });

    const terms = screen.getByRole("checkbox");
    expect(terms).toHaveAttribute("id", "onboarding-accept-terms");
    expect(terms).toHaveAttribute("aria-invalid", "true");
    expect(terms).toHaveAccessibleDescription("You must accept the Conditions of Business");
  });

  it("draws the terms box as the lax Checkbox, 20px under client density with an ink fill (CSW-18)", () => {
    renderForm();
    const terms = screen.getByRole("checkbox", { name: /I agree to/ });
    const classes = terms.className.split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining([
        "in-data-[lax-density=client]:size-5",
        "data-[state=checked]:bg-lax-ink",
      ]),
    );
    expect(classes).not.toContain("size-6");
    expect(terms.closest("[data-lax-density]")).toHaveAttribute("data-lax-density", "client");
    fireEvent.click(terms);
    expect(terms).toHaveAttribute("data-state", "checked");
  });

  it("has no axe violations", async () => {
    const { container } = renderForm();
    const axe = (await import("axe-core")).default;
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      // jsdom does not paint, so contrast is checked in the browser captures.
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it("links an invalid phone number to its input, announced only by the summary", async () => {
    renderForm({ first: "Ada", last: "Lovelace" });
    fireEvent.click(screen.getByRole("checkbox"));
    const phone = screen.getByRole("textbox", { name: "Phone number (optional)" });
    fireEvent.change(phone, { target: { value: "12" } });
    submit();

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    const link = within(summary).getByRole("link");
    expect(link).toHaveAttribute("href", "#onboarding-phone");
    expect(phone).toHaveAttribute("id", "onboarding-phone");
    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(phone).toHaveAttribute("aria-describedby", "onboarding-phone-error");
    expect(phone).toHaveAccessibleDescription(link.textContent ?? "");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(submitAccountOnboarding).not.toHaveBeenCalled();
  });

  it("lists a bad phone number in the summary even while other fields are invalid", async () => {
    renderForm();
    fireEvent.change(screen.getByRole("textbox", { name: "Phone number (optional)" }), {
      target: { value: "12" },
    });
    submit();

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    expect(
      within(summary)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual([
      "#onboarding-first-name",
      "#onboarding-last-name",
      "#onboarding-phone",
      "#onboarding-accept-terms",
    ]);
  });

  it("sends trimmed names and continues once the form is valid", async () => {
    renderForm({ first: " Ada ", last: "Lovelace" });
    fireEvent.click(screen.getByRole("checkbox"));
    submit();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"));
    expect(submitAccountOnboarding).toHaveBeenCalledWith({
      firstName: "Ada",
      lastName: "Lovelace",
      persona: "individual",
      acceptTerms: true,
    });
  });

  it("shows a save failure in a notice and keeps the person on the form", async () => {
    submitAccountOnboarding.mockResolvedValue({ ok: false, message: "Something went wrong" });
    renderForm({ first: "Ada", last: "Lovelace" });
    fireEvent.click(screen.getByRole("checkbox"));
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    expect(replace).not.toHaveBeenCalled();
  });
});

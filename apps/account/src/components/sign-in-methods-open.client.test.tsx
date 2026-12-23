// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/application/account-identity-actions.server", () => ({
  removeSignInMethodAction: vi.fn(),
}));

const { SignInMethodsList } = await import("./sign-in-methods-list.client");

afterEach(cleanup);

describe("Password row", () => {
  it("opens the password form in place and closes it again", () => {
    render(
      <SignInMethodsList
        rows={[
          {
            kind: "password",
            title: "Password",
            isSet: true,
            status: "Set",
            detail: "Sign in with your email and password.",
            actionLabel: "Change",
          },
        ]}
        hint={null}
        returnTo="/account/security"
        passwordPanel={<p>Password form</p>}
        twoStep={{ title: "Two-step verification", href: "https://auth.example/2fa" }}
      />,
    );
    const change = screen.getByRole("button", { name: "Change" });
    const panel = document.getElementById(change.getAttribute("aria-controls") ?? "");
    expect(change.getAttribute("aria-expanded")).toBe("false");
    expect(panel?.hidden).toBe(true);
    fireEvent.click(change);
    expect(change.getAttribute("aria-expanded")).toBe("true");
    expect(panel?.hidden).toBe(false);
    fireEvent.click(change);
    expect(panel?.hidden).toBe(true);
  });
});

describe("Password status badge", () => {
  const row = (isSet: boolean) =>
    ({
      kind: "password",
      title: "Password",
      isSet,
      status: isSet ? "Set" : "Not set",
      detail: "Sign in with your email and password.",
      actionLabel: isSet ? "Change" : "Add a password",
    }) as const;
  const list = (isSet: boolean) => (
    <SignInMethodsList
      rows={[row(isSet)]}
      hint={null}
      returnTo="/account/security"
      passwordPanel={<p>Password form</p>}
      twoStep={{ title: "Two-step verification", href: "https://auth.example/2fa" }}
    />
  );

  it("draws Set with the check Verified uses, not a hollow ring", () => {
    const { container } = render(list(true));
    const badge = screen.getByText("Set").closest("[data-tone]");
    expect(badge?.getAttribute("data-tone")).toBe("success");
    expect(container.querySelector('[data-shape="check"]')).not.toBeNull();
    expect(container.querySelector('[data-shape="ring"]')).toBeNull();
  });

  it("keeps Not set neutral", () => {
    render(list(false));
    expect(screen.getByText("Not set").closest("[data-tone]")?.getAttribute("data-tone")).toBe(
      "neutral",
    );
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhoneEditor } from "./phone-editor.client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/application/account-identity-actions.server", () => ({
  removePhoneAction: vi.fn(),
  sendPhoneCodeAction: vi.fn(),
  verifyPhoneAction: vi.fn(),
}));

afterEach(cleanup);

describe("PhoneEditor error summary", () => {
  it("shows a one-field form's mistake under the field only, with no summary", () => {
    render(<PhoneEditor phone={null} phoneVerified={false} returnTo="/account/contact" />);
    fireEvent.click(screen.getByRole("button", { name: /add|change/i }));
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(screen.queryByText("There is a problem")).toBeNull();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
});

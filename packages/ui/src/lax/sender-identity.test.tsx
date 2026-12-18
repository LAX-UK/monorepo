import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SenderIdentity } from "./sender-identity.js";

describe("SenderIdentity", () => {
  it("is a group labelled Sending as, with the name and the full email", () => {
    render(<SenderIdentity name="Ada Lovelace" email="ada@example.com" onSignOut={() => {}} />);
    const group = screen.getByRole("group", { name: "Sending as" });
    expect(group.textContent).toContain("Ada Lovelace");
    expect(group.textContent).toContain("ada@example.com");
  });

  it("shows only the email for an account with no name", () => {
    render(<SenderIdentity name="  " email="ada@example.com" onSignOut={() => {}} />);
    const group = screen.getByRole("group", { name: "Sending as" });
    expect(group.textContent).toContain("ada@example.com");
    expect(group.textContent).not.toContain("·");
  });

  it("signs out from a button whose name says which account, reachable by keyboard", () => {
    const onSignOut = vi.fn();
    render(<SenderIdentity name="Ada" email="ada@example.com" onSignOut={onSignOut} />);
    const button = screen.getByRole("button", { name: "Sign out of ada@example.com" });
    expect(button.getAttribute("type")).toBe("button");
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("disables the action while signing out", () => {
    render(<SenderIdentity email="ada@example.com" onSignOut={() => {}} signingOut />);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("lets a long email wrap instead of overflowing 375px", () => {
    render(
      <SenderIdentity email="a.very.long.address@subdomain.example.com" onSignOut={() => {}} />,
    );
    expect(screen.getByRole("group").innerHTML).toContain("[overflow-wrap:anywhere]");
  });
});

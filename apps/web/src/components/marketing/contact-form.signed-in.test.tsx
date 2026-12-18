import { ContactForm } from "@/components/marketing/contact-form";
import { AuthSessionContext } from "@/lib/auth/auth-session-provider";
import type { SessionUser } from "@/lib/data/contracts";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const submit = vi.fn();
const logout = vi.fn();

vi.mock("@/app/(marketing)/contact/actions", () => ({
  submitContactFormResult: (values: unknown, ...rest: unknown[]) => submit(values, ...rest),
}));
vi.mock("@/lib/auth/use-logout", () => ({
  useLogout: () => ({ logout, pending: false }),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: React.ReactNode; href: string }) => (
    <a {...props}>{children}</a>
  ),
}));

beforeAll(async () => {
  await import("@/components/marketing/contact-form.validation");
}, 30_000);

const account = {
  id: "u1",
  email: "ada@example.com",
  name: "Ada Lovelace",
  role: "client",
} as SessionUser;

function renderSignedIn(user: SessionUser, ui = <ContactForm />) {
  return render(
    <AuthSessionContext.Provider value={{ user, pending: false, refetch: async () => {} }}>
      {ui}
    </AuthSessionContext.Provider>,
  );
}

describe("ContactForm, signed in", () => {
  beforeEach(() => {
    submit.mockReset();
    logout.mockReset();
  });

  it("shows who it is sent as instead of the name and email fields", () => {
    renderSignedIn(account);
    const group = screen.getByRole("group", { name: "Sending as" });
    expect(group.textContent).toContain("Ada Lovelace");
    expect(group.textContent).toContain("ada@example.com");
    expect(screen.queryByLabelText("First name")).toBeNull();
    expect(screen.queryByLabelText("Last name")).toBeNull();
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  it("sends under the account's name and email", async () => {
    submit.mockResolvedValue({ ok: true, data: undefined });
    renderSignedIn(account);
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "A question here." } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("Message sent");
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ email: "ada@example.com", name: "Ada Lovelace" }),
    );
  });

  it("asks only for the name when the account has none, and still hides the email", async () => {
    submit.mockResolvedValue({ ok: true, data: undefined });
    renderSignedIn({ ...account, name: "" });
    const group = screen.getByRole("group", { name: "Sending as" });
    expect(group.textContent).toContain("ada@example.com");
    expect(screen.queryByLabelText("Email")).toBeNull();
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "A question here." } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("Message sent");
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ email: "ada@example.com", firstName: "Ada" }),
    );
  });

  it("shows the refusal when the account could not be confirmed, in the form's notice", async () => {
    submit.mockResolvedValue({
      ok: false,
      error:
        "We could not confirm your account. Sign out and send the enquiry as a guest, or try again.",
      status: 403,
    });
    renderSignedIn(account);
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "A question here." } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    const notice = await screen.findByRole("alert", { name: "We couldn't send your message" });
    expect(notice.textContent).toContain("We could not confirm your account.");
    expect(screen.queryByText("Message sent")).toBeNull();
  });

  it("signs out from the row", () => {
    renderSignedIn(account);
    fireEvent.click(screen.getByRole("button", { name: "Sign out of ada@example.com" }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("still shows a summary and inline errors for the fields it does ask for", async () => {
    renderSignedIn(account);
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    await waitFor(() => expect(summary).toHaveFocus());
    expect(screen.getAllByText("Enter your message")).toHaveLength(2);
    expect(submit).not.toHaveBeenCalled();
  });

  it("is unchanged for a guest: name and email fields, no Sending as row", () => {
    render(<ContactForm />);
    expect(screen.queryByRole("group", { name: "Sending as" })).toBeNull();
    expect(screen.getByLabelText("First name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });
});

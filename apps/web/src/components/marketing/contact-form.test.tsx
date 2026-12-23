import { ContactForm } from "@/components/marketing/contact-form";
import type { AboutLot } from "@/lib/contact/contact-dispatcher";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const submit = vi.fn();

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function leave(label: string) {
  fireEvent.blur(screen.getByLabelText(label));
}

function fillValid() {
  type("First name", "Ada");
  type("Email", "ada@example.com");
  type("Message", "A question about a lot.");
}

vi.mock("@/app/(marketing)/contact/actions", () => ({
  submitContactFormResult: (values: unknown, ...rest: unknown[]) => submit(values, ...rest),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: React.ReactNode; href: string }) => (
    <a {...props}>{children}</a>
  ),
}));

// The form's check is loaded on first use; load it once up front so the first test does not
// spend its wait on transforming the module.
beforeAll(async () => {
  await import("@/components/marketing/contact-form.validation");
}, 30_000);

describe("ContactForm", () => {
  beforeEach(() => {
    submit.mockReset();
    document.title = "Contact";
  });

  it("shows a summary that takes focus and names each problem in plain words", async () => {
    render(<ContactForm />);
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    await waitFor(() => expect(summary).toHaveFocus());
    expect(screen.getAllByText("Enter your first name")).toHaveLength(2);
    expect(screen.getAllByText("Enter your email address")).toHaveLength(2);
    expect(screen.getAllByText("Enter your message")).toHaveLength(2);
    expect(document.title).toBe("Error: Contact");
    expect(submit).not.toHaveBeenCalled();
  });

  it("links each summary line to its field", async () => {
    render(<ContactForm />);
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    const link = await screen.findByRole("link", { name: "Enter your email address" });
    expect(link).toHaveAttribute("href", "#contact-email");
    fireEvent.click(link);
    expect(screen.getByLabelText("Email")).toHaveFocus();
  });

  it("rechecks a field when it is left, once the form has been submitted", async () => {
    render(<ContactForm />);
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByRole("alert", { name: "There is a problem" });

    type("Email", "not-an-email");
    leave("Email");
    await waitFor(() =>
      expect(screen.getAllByText("Enter an email address like name@example.com")).toHaveLength(2),
    );

    type("Email", "ada@example.com");
    leave("Email");
    await waitFor(() =>
      expect(screen.queryByText("Enter an email address like name@example.com")).toBeNull(),
    );
  });

  it("does not show errors before the first submit", async () => {
    render(<ContactForm />);
    leave("Email");
    expect(screen.queryByText("Enter your email address")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says what went wrong when sending fails and keeps what was typed", async () => {
    submit.mockResolvedValue({ ok: false, error: "boom" });
    render(<ContactForm />);
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("We couldn't send your message")).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toHaveValue("A question about a lot.");
  });

  it("confirms with a success notice once sent", async () => {
    submit.mockResolvedValue({ ok: true, data: undefined });
    render(<ContactForm />);
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("Message sent")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("we've received your message");
  });

  describe("about a lot", () => {
    const lot: AboutLot = {
      lotId: "6f1c1c1e-8a53-4c0a-9d56-0c1f7d6b2a10",
      lotNumber: 12,
      title: "Untitled (Blue)",
      artistName: "Jane Doe",
      saleTitle: "Modern and Post-War Art",
      picturePath: null,
    };

    it("shows the About card with the lot, artist and sale, the Buying topic and the hint", () => {
      render(<ContactForm lot={lot} />);

      const card = screen.getByTestId("contact-about-lot");
      expect(card).toHaveTextContent("About");
      expect(card).toHaveTextContent("Lot 12 · Untitled (Blue)");
      expect(card).toHaveTextContent("Jane Doe");
      expect(card).toHaveTextContent("Modern and Post-War Art");
      expect(screen.getByText("No image yet")).toBeInTheDocument();
      expect(screen.getByLabelText("Topic")).toHaveValue("buying");
      expect(screen.getByLabelText("Message")).toHaveValue("");
      expect(screen.getByText("Ask about condition, price or viewing.")).toBeInTheDocument();
    });

    it("names the lot alone when it has no number or artist", () => {
      render(<ContactForm lot={{ ...lot, lotNumber: null, artistName: null }} />);
      const card = screen.getByTestId("contact-about-lot");
      expect(card).not.toHaveTextContent("Lot ");
      expect(card).not.toHaveTextContent("Jane Doe");
      expect(card).toHaveTextContent("Untitled (Blue)");
    });

    it("sends the lot id with the message", async () => {
      submit.mockResolvedValue({ ok: true, data: undefined });
      render(<ContactForm lot={lot} />);
      fillValid();
      fireEvent.click(screen.getByRole("button", { name: "Send message" }));

      expect(await screen.findByText("Message sent")).toBeInTheDocument();
      expect(submit).toHaveBeenCalledWith(
        expect.objectContaining({ topic: "buying", message: "A question about a lot." }),
        lot.lotId,
      );
    });

    it("drops the card, the hint and the lot id with Not about this work?", async () => {
      submit.mockResolvedValue({ ok: true, data: undefined });
      render(<ContactForm lot={lot} />);

      fireEvent.click(screen.getByRole("link", { name: "Not about this work?" }));

      expect(screen.queryByTestId("contact-about-lot")).toBeNull();
      expect(screen.queryByText("Ask about condition, price or viewing.")).toBeNull();
      fillValid();
      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
      await screen.findByText("Message sent");
      expect(submit).toHaveBeenCalledWith(expect.anything());
    });

    it("keeps the form rule: a summary and inline errors when two or more fields are wrong", async () => {
      render(<ContactForm lot={lot} />);
      fireEvent.click(screen.getByRole("button", { name: "Send message" }));

      await screen.findByRole("alert", { name: "There is a problem" });
      expect(screen.getAllByText("Enter your email address")).toHaveLength(2);
      expect(screen.getAllByText("Enter your message")).toHaveLength(2);
      expect(screen.getByTestId("contact-about-lot")).toBeInTheDocument();
      expect(submit).not.toHaveBeenCalled();
    });
  });

  describe("without a lot (none named, ineligible, unknown or stale)", () => {
    it("is the plain contact form: no About card, no hint, no lot id sent", async () => {
      submit.mockResolvedValue({ ok: true, data: undefined });
      render(<ContactForm lot={null} />);

      expect(screen.queryByTestId("contact-about-lot")).toBeNull();
      expect(screen.queryByText("Ask about condition, price or viewing.")).toBeNull();
      fillValid();
      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
      await screen.findByText("Message sent");
      expect(submit).toHaveBeenCalledWith(expect.anything());
    });
  });
});

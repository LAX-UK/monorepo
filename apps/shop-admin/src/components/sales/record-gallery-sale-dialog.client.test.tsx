// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const recordThirdPartySale = vi.fn();
const recordGallerySale = vi.fn();
const searchPartyOptions = vi.fn();
const searchArtworkOptions = vi.fn();
const searchEditionOptions = vi.fn();

vi.mock("@/server/application/admin-sales-actions.server", () => ({
  recordThirdPartySale,
  recordGallerySale,
}));
vi.mock("@/server/application/admin-lookup-actions.server", () => ({
  searchPartyOptions,
  searchArtworkOptions,
  searchEditionOptions,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/third-party-sales",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
);
vi.mock("sonner", () => ({ toast, Toaster: () => null }));
vi.mock("@auction/ui/components/popover", async () =>
  (await import("@/test/radix-stubs")).popoverStub(),
);
vi.mock("@auction/ui/components/dropdown-menu", async () =>
  (await import("@/test/radix-stubs")).dropdownMenuStub(),
);

const { installLayoutStubs } = await import("@/test/radix-stubs");
installLayoutStubs();
const { RecordThirdPartySaleDialog } = await import("./record-third-party-sale-dialog.client");

const SOLD = {
  ok: true,
  data: {
    orderId: "00000000-0000-4000-8000-000000000041",
    orderReference: "LAX-S-10041",
    status: "sold",
    printLabel: "7/24",
    editionNumber: 7,
  },
};

async function choose(trigger: HTMLElement, option: RegExp) {
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

function renderDialog(onOpenChange = vi.fn()) {
  render(<RecordThirdPartySaleDialog open onOpenChange={onOpenChange} gallery />);
  return screen.getByRole("dialog", { name: "Record a sale made outside the shop" });
}

beforeEach(() => {
  recordThirdPartySale
    .mockReset()
    .mockResolvedValue({ ok: true, data: { id: "x", status: "draft" } });
  recordGallerySale.mockReset().mockResolvedValue(SOLD);
  toast.success.mockReset();
  searchPartyOptions.mockResolvedValue([
    { id: "p-1", label: "Test Client", description: "client@example.test", meta: "Person" },
  ]);
  searchArtworkOptions.mockResolvedValue([
    { id: "a-1", label: "Vessel Study", description: "Test Artist" },
  ]);
  searchEditionOptions.mockResolvedValue([
    { id: "e-1", label: "Vessel Study, 2/24", description: "Test Artist", meta: "Available" },
  ]);
});

describe("recording a sale made outside the shop, with gallery sales on", () => {
  it("asks who made the sale first, starting on the gallery", () => {
    const dialog = renderDialog();
    expect(within(dialog).getByRole("radio", { name: /Sold by LAX in the gallery/ })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /Sold by someone else/ })).not.toBeChecked();
    expect(within(dialog).getByRole("combobox", { name: "Print" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Record gallery sale" })).toBeInTheDocument();
  });

  it("names every missing answer in a summary and beside its field, and sends nothing", async () => {
    const dialog = renderDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Record gallery sale" }));
    const summary = await within(dialog).findByRole("alert");
    for (const message of [
      "Choose the print that was sold.",
      "Enter the amount the buyer pays in pounds.",
      "Choose the gallery the print is collected from.",
      "Say whether the buyer has paid in full.",
    ]) {
      expect(within(summary).getByText(message)).toBeInTheDocument();
      expect(within(dialog).getAllByText(message)).toHaveLength(2);
    }
    expect(recordGallerySale).not.toHaveBeenCalled();
  });

  it("moves focus to the error summary, not the reference field, when the reference is shown", async () => {
    const dialog = renderDialog();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Yes, paid in full/ }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Card terminal" }));
    expect(within(dialog).getByLabelText("Terminal receipt number")).toBeInTheDocument();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      fireEvent.click(within(dialog).getByRole("button", { name: "Record gallery sale" }));
      const summary = await within(dialog).findByRole("alert");
      await waitFor(() => expect(summary.contains(document.activeElement)).toBe(true));
      expect(document.activeElement).not.toBe(
        within(dialog).getByLabelText("Terminal receipt number"),
      );
    }
    expect(recordGallerySale).not.toHaveBeenCalled();
  });

  it("records a walk-in sale paid on the card terminal, with no client", async () => {
    const onOpenChange = vi.fn();
    const dialog = renderDialog(onOpenChange);
    await choose(within(dialog).getByRole("combobox", { name: "Print" }), /Vessel Study/);
    fireEvent.change(within(dialog).getByLabelText("Amount the buyer pays"), {
      target: { value: "450" },
    });
    fireEvent.click(within(dialog).getByRole("radio", { name: "New Cavendish Street" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: /Yes, paid in full/ }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Card terminal" }));

    // The reference is asked for, and is required, once the card terminal is chosen.
    fireEvent.click(within(dialog).getByRole("button", { name: "Record gallery sale" }));
    expect(
      (
        await within(dialog).findAllByText(
          "Enter the terminal receipt number, so finance can match the payment.",
        )
      ).length,
    ).toBe(2);
    fireEvent.change(within(dialog).getByLabelText("Terminal receipt number"), {
      target: { value: "T-0042" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Record gallery sale" }));

    await waitFor(() => expect(recordGallerySale).toHaveBeenCalledTimes(1));
    expect(recordGallerySale).toHaveBeenCalledWith({
      artworkId: "a-1",
      unitPricePence: 45000,
      clientPartyId: null,
      paidInFull: true,
      paymentMethod: "card_terminal",
      paymentReference: "T-0042",
      fulfilment: "collect_new_cavendish",
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(toast.success).toHaveBeenCalledWith(
      "Gallery sale LAX-S-10041 recorded: print 7/24 sold",
    );
  });

  it("reserves the print for a client who has not paid in full, asking no payment", async () => {
    recordGallerySale.mockResolvedValue({
      ok: true,
      data: { ...SOLD.data, status: "reserved", printLabel: null },
    });
    const dialog = renderDialog();
    await choose(within(dialog).getByRole("combobox", { name: "Print" }), /Vessel Study/);
    fireEvent.change(within(dialog).getByLabelText("Amount the buyer pays"), {
      target: { value: "£1,200.50" },
    });
    await choose(within(dialog).getByRole("combobox", { name: /Client/ }), /Test Client/);
    fireEvent.click(within(dialog).getByRole("radio", { name: "Brunswick" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: /Not yet/ }));
    expect(within(dialog).queryByRole("radio", { name: "Card terminal" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Record gallery sale" }));

    await waitFor(() => expect(recordGallerySale).toHaveBeenCalledTimes(1));
    expect(recordGallerySale).toHaveBeenCalledWith(
      expect.objectContaining({
        unitPricePence: 120050,
        clientPartyId: "p-1",
        paidInFull: false,
        paymentMethod: null,
        paymentReference: null,
        fulfilment: "collect_brunswick",
      }),
    );
  });

  it("keeps today's third-party sale when someone else made it", async () => {
    const dialog = renderDialog();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Sold by someone else/ }));
    expect(within(dialog).queryByRole("combobox", { name: "Print" })).toBeNull();
    await choose(within(dialog).getByRole("combobox", { name: "Edition" }), /Vessel Study, 2\/24/);
    expect(within(dialog).getByRole("button", { name: "Record sale" })).toBeInTheDocument();
    expect(recordGallerySale).not.toHaveBeenCalled();
  });
});

describe("review fixes on the gallery form", () => {
  it("keeps focus on the error summary with the reference field shown (finding 3)", async () => {
    const dialog = renderDialog();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Yes, paid in full/ }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Card terminal" }));
    expect(within(dialog).getByLabelText("Terminal receipt number")).toBeInTheDocument();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      fireEvent.click(within(dialog).getByRole("button", { name: "Record gallery sale" }));
      const summary = await within(dialog).findByRole("alert");
      await waitFor(() => expect(summary.contains(document.activeElement)).toBe(true));
      // Give React Hook Form's own focus pass its turn: it must not take focus to the input.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(summary.contains(document.activeElement)).toBe(true);
      expect(document.activeElement?.tagName).not.toBe("INPUT");
    }
    expect(recordGallerySale).not.toHaveBeenCalled();
  });

  it("asks for the client of a sale not paid in full, and sends nothing (finding 7)", async () => {
    const dialog = renderDialog();
    await choose(within(dialog).getByRole("combobox", { name: "Print" }), /Vessel Study/);
    fireEvent.change(within(dialog).getByLabelText("Amount the buyer pays"), {
      target: { value: "450" },
    });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Brunswick" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: /Not yet/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Record gallery sale" }));
    const message =
      "Choose the client the print is reserved for. A walk-in buyer pays in full there and then.";
    expect((await within(dialog).findAllByText(message)).length).toBe(2);
    expect(recordGallerySale).not.toHaveBeenCalled();
  });

  it("starts the amount at the print's listing price and says when it differs (finding 8)", async () => {
    searchArtworkOptions.mockResolvedValue([
      { id: "a-1", label: "Vessel Study", description: "Test Artist", pricePence: 45_000 },
    ]);
    const dialog = renderDialog();
    await choose(within(dialog).getByRole("combobox", { name: "Print" }), /Vessel Study/);
    const amount = within(dialog).getByLabelText("Amount the buyer pays") as HTMLInputElement;
    await waitFor(() => expect(amount.value).toMatch(/450/));
    expect(within(dialog).getByText(/Listing price £450\.00\./)).toBeInTheDocument();
    fireEvent.change(amount, { target: { value: "45" } });
    expect(
      await within(dialog).findByText(/Differs from the listing price of £450\.00/),
    ).toBeInTheDocument();
  });
});

describe("recording a sale made outside the shop, with gallery sales off", () => {
  it("is today's third-party sale dialog, with no choice", () => {
    render(<RecordThirdPartySaleDialog open onOpenChange={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Record a third-party sale" });
    expect(within(dialog).queryByRole("radio", { name: /gallery/ })).toBeNull();
    expect(within(dialog).getByRole("combobox", { name: "Edition" })).toBeInTheDocument();
  });
});

import { BOOKS_INTEGRATION_PATH, toBooksCardModel } from "@/lib/admin/finance/books-connection.vm";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BooksConnectionCard } from "./books-connection-card";

const connection = {
  organizationId: "20121345788",
  organizationName: "London Auction Xchange (test)",
  legalEntity: "london_auction_xchange" as const,
  connectedBy: { id: "u1", name: "Sam Finance" },
  connectedAt: "2026-12-01T10:00:00.000Z",
  lastRefreshedAt: "2026-12-20T09:00:00.000Z",
  status: "healthy" as const,
  lastRefreshErrorCode: null,
  orphan: false,
};

function renderCard(model: ReturnType<typeof toBooksCardModel>) {
  const connectAction = vi.fn(async (_form: FormData) => undefined);
  const disconnectAction = vi.fn(async (_form: FormData) => undefined);
  render(
    <StaffTooltipProvider>
      <BooksConnectionCard
        model={model}
        connectAction={connectAction}
        disconnectAction={disconnectAction}
      />
    </StaffTooltipProvider>,
  );
  return { connectAction, disconnectAction };
}

const BID_ENTITY = {
  legalEntity: "london_auction_xchange",
  legalName: "London Auction Xchange LTD",
} as const;
const ART_ENTITY = {
  legalEntity: "london_art_exchange",
  legalName: "London Art Exchange Ltd",
} as const;

const ready = (connections: (typeof connection)[], canAct = true, configured = true) =>
  toBooksCardModel({
    status: { configured, entities: [BID_ENTITY, ART_ENTITY], connections },
    forbidden: false,
    manage: canAct,
  });

describe("BooksConnectionCard", () => {
  it("not connected: offers a connect form for each company", () => {
    renderCard(ready([]));
    expect(screen.getAllByText("Not connected")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Connect Books" })).toHaveLength(2);
    expect(screen.queryByText(/Disconnect/)).toBeNull();
  });

  it("connected: shows the organisation, who connected it and no connect form for it", () => {
    renderCard(ready([connection]));
    expect(screen.getAllByText("Connected").length).toBeGreaterThan(0);
    expect(screen.getByText("London Auction Xchange (test)")).toBeTruthy();
    expect(screen.getByText("20121345788")).toBeTruthy();
    expect(screen.getByText("Sam Finance")).toBeTruthy();
    // Only the other company, which is not connected, has a form.
    expect(screen.getAllByRole("button", { name: "Connect Books" })).toHaveLength(1);
  });

  it("connected: disconnect asks first, then submits the organisation id", async () => {
    const { disconnectAction } = renderCard(ready([connection]));
    fireEvent.keyDown(screen.getByRole("button", { name: /More actions for Bid/ }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: /Disconnect Books/ }));
    expect(disconnectAction).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect Books" }));
    await vi.waitFor(() => expect(disconnectAction).toHaveBeenCalledTimes(1));
    const form = disconnectAction.mock.calls[0]?.[0];
    expect(form?.get("organizationId")).toBe("20121345788");
  });

  it("refresh failing: says so in words and offers Reconnect with the id filled in", () => {
    renderCard(
      ready([
        { ...connection, status: "needs_reauth", lastRefreshErrorCode: "zoho_books_invalid_grant" },
      ] as never),
    );
    expect(screen.getByText("Needs reconnecting")).toBeTruthy();
    expect(screen.getByText(/Zoho no longer accepts the saved sign-in/)).toBeTruthy();
    expect(screen.queryByText(/zoho_books_invalid_grant/)).toBeNull();
    expect(screen.getByRole("button", { name: "Reconnect Books" })).toBeTruthy();
    // The notice is the explanation alone: no second title above it.
    expect(screen.queryByText("Zoho stopped accepting this connection")).toBeNull();
    // Only the other company's connect form has an input; the reconnect form has none.
    const fields = screen.getAllByRole("textbox", {
      name: /Books organisation ID/,
    }) as HTMLInputElement[];
    expect(fields).toHaveLength(1);
    expect(fields[0]?.value).toBe("");
    expect(fields[0]?.readOnly).toBe(false);
    // The reconnect keeps the organisation: it travels as a hidden field.
    const reconnectForm = screen.getByRole("button", { name: "Reconnect Books" }).closest("form");
    const hidden = reconnectForm?.querySelector<HTMLInputElement>('input[name="organizationId"]');
    expect(hidden?.type).toBe("hidden");
    expect(hidden?.value).toBe("20121345788");
    expect(reconnectForm?.querySelector('input[type="text"], input:not([type])')).toBeNull();
    expect(screen.getByText(/disconnect this one first/i)).toBeTruthy();
  });

  it("no permission: explains and offers nothing", () => {
    renderCard(
      toBooksCardModel({
        status: null,
        forbidden: true,
        manage: false,
      }),
    );
    expect(screen.getByText("View only")).toBeTruthy();
    expect(screen.getByText(/Ask someone who can manage Books connections\./)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("view only (cannot act): shows the connection without any action", () => {
    renderCard(ready([connection], false));
    expect(screen.getByText("Sam Finance")).toBeTruthy();
    expect(screen.getByText("View only")).toBeTruthy();
    expect(screen.getByText(/Ask someone who can manage Books connections\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connect Books" })).toBeNull();
    expect(screen.queryByRole("button", { name: /More actions/ })).toBeNull();
  });

  it("not set up: a notice and no connect form", () => {
    renderCard(ready([], true, false));
    expect(screen.getByText("Books sign-in is not set up here")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connect Books" })).toBeNull();
  });

  it("unavailable: a notice only", () => {
    renderCard(
      toBooksCardModel({
        status: null,
        forbidden: false,
        manage: true,
      }),
    );
    expect(screen.getByText("Books connection unavailable")).toBeTruthy();
  });

  it("orphan rows: listed with a Disconnect that asks first and submits that organisation", async () => {
    const stray = {
      ...connection,
      organizationId: "20000000009",
      organizationName: null,
      legalEntity: null,
      orphan: true,
    };
    const { disconnectAction } = renderCard(ready([connection, stray] as never));
    expect(screen.getByText("Not in use")).toBeTruthy();
    expect(screen.getByText("20000000009")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(disconnectAction).not.toHaveBeenCalled();
    const buttons = await screen.findAllByRole("button", { name: "Disconnect" });
    fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
    await vi.waitFor(() => expect(disconnectAction).toHaveBeenCalledTimes(1));
    expect(disconnectAction.mock.calls[0]?.[0]?.get("organizationId")).toBe("20000000009");
  });

  it("orphan rows: shown without a Disconnect to someone who cannot manage", () => {
    renderCard(ready([{ ...connection, legalEntity: null, orphan: true }] as never, false));
    expect(screen.getByText("Not in use")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
  });
});

describe("BooksConnectionCard on Finance › Accounting (Bid admin)", () => {
  const accounting = (manage: boolean, connections = [connection]) =>
    toBooksCardModel({
      status: { configured: true, entities: [BID_ENTITY], connections },
      forbidden: false,
      manage,
      managedAt: BOOKS_INTEGRATION_PATH,
    });

  it("shows one company's row, and nothing of the other company", () => {
    const { container } = render(
      <StaffTooltipProvider>
        <BooksConnectionCard model={accounting(true)} />
      </StaffTooltipProvider>,
    );
    expect(screen.getByRole("heading", { name: "London Auction Xchange LTD" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
    expect(container.textContent).not.toMatch(/Art Exchange|Protected Art/);
  });

  it("only reports status: no connect form, no disconnect, no view-only badge", () => {
    const none = accounting(true, []);
    render(
      <StaffTooltipProvider>
        <BooksConnectionCard model={none} />
      </StaffTooltipProvider>,
    );
    expect(screen.getByText("Not connected")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText("View only")).toBeNull();
  });

  it("links to Finance › Zoho Books for someone who may manage connections", () => {
    render(
      <StaffTooltipProvider>
        <BooksConnectionCard model={accounting(true)} />
      </StaffTooltipProvider>,
    );
    expect(screen.getByRole("link", { name: "Finance › Zoho Books" })).toHaveAttribute(
      "href",
      BOOKS_INTEGRATION_PATH,
    );
  });

  it("says where it is managed, without a link, to someone who may not open that page", () => {
    render(
      <StaffTooltipProvider>
        <BooksConnectionCard model={accounting(false)} />
      </StaffTooltipProvider>,
    );
    expect(screen.queryByRole("link", { name: /Zoho Books/ })).toBeNull();
    expect(screen.getByText(/Connections are managed in Finance › Zoho Books/)).toBeTruthy();
  });
});

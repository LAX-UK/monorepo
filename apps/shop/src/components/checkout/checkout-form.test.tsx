import { confirmCheckoutPrices } from "@/app/actions/checkout-price.actions";
/** @vitest-environment jsdom */
import { startCheckout } from "@/app/actions/checkout.actions";
import { requestDeliveryQuote } from "@/app/actions/delivery-quote.actions";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { presentCheckoutDeliveryOptions } from "@/lib/checkout/checkout-delivery";
import type { BasketView, SavedDeliveryAddress } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/checkout.actions", () => ({ startCheckout: vi.fn() }));
vi.mock("@/app/actions/checkout-price.actions", () => ({ confirmCheckoutPrices: vi.fn() }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/actions/delivery-quote.actions", () => ({
  requestDeliveryQuote: vi.fn(),
  requestGuestDeliveryQuote: vi.fn(),
}));
vi.mock("next/image", () => ({ default: () => null }));

const startMock = vi.mocked(startCheckout);
const quoteMock = vi.mocked(requestDeliveryQuote);

const savedHome: SavedDeliveryAddress = {
  id: "00000000-0000-4000-8000-0000000000a1",
  label: "Home",
  recipientName: "Ada Lovelace",
  line1: "1 High Street",
  line2: null,
  city: "London",
  postcode: "SW1A 1AA",
  country: "GB",
  phone: null,
  isDefaultShipping: true,
};

const basket: BasketView = {
  basketId: "00000000-0000-4000-8000-000000000990",
  lines: [
    {
      lineId: "00000000-0000-4000-8000-000000000001",
      artworkSlug: "warm-basket",
      artworkTitle: "Warm Basket",
      productVariantId: null,
      productSlug: null,
      productTitle: null,
      variantSku: null,
      unitPricePence: 12000,
      quantity: 1,
      soldOut: false,
      priceChanged: false,
      outOfStock: false,
      imageUrl: null,
    },
  ],
  merchandiseSubtotalPence: 12000,
  expiresAt: "2026-12-01T00:00:00.000Z",
};

function renderForm(guest?: { email: string }, savedAddresses: SavedDeliveryAddress[] = []) {
  return render(
    <CheckoutForm
      basket={basket}
      deliveryOptions={presentCheckoutDeliveryOptions({
        now: new Date("2026-10-26T10:00:00Z"),
        times: { ukDelivery: null, collection: null },
      })}
      savedAddresses={savedAddresses}
      customerEmail="ada@example.test"
      showTermsNotice
      manageAddressesHref={null}
      {...(guest
        ? {
            guest: {
              ...guest,
              marketingConsent: false,
              onChangeEmail: vi.fn(),
              onSignInRequired: vi.fn(),
            },
          }
        : {})}
    />,
  );
}

describe("CheckoutForm", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    startMock.mockReset();
    refresh.mockReset();
    vi.mocked(confirmCheckoutPrices).mockReset();
    quoteMock.mockReset();
  });

  it("checks the form on submit, summarises the problems and keeps the entry", () => {
    renderForm();
    const submit = screen.getByRole("button", { name: "Continue to secure payment" });
    expect(submit.getAttribute("type")).toBe("submit");
    fireEvent.change(screen.getByRole("textbox", { name: /Full name/ }), {
      target: { value: "Ada Lovelace" },
    });
    fireEvent.click(submit);

    const summary = screen.getByRole("alert", { name: "There is a problem" });
    expect(document.activeElement).toBe(summary);
    expect(screen.getByRole("link", { name: "Enter a postcode" }).getAttribute("href")).toBe(
      "#checkout-postcode",
    );
    expect(screen.getByRole("textbox", { name: /Postcode/ }).getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect((screen.getByRole("textbox", { name: /Full name/ }) as HTMLInputElement).value).toBe(
      "Ada Lovelace",
    );
    expect(startMock).not.toHaveBeenCalled();
  });

  it("clears a field's error as soon as it is fixed", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Town or city/ }), {
      target: { value: "Leeds" },
    });
    expect(screen.queryByRole("link", { name: "Enter a town or city" })).toBeNull();
    expect(screen.getByRole("textbox", { name: /Town or city/ }).hasAttribute("aria-invalid")).toBe(
      false,
    );
  });

  it("shows a server refusal beside the button without losing anything entered", async () => {
    startMock.mockResolvedValue({ kind: "error", message: "Your basket changed." });
    renderForm();
    const values: Record<string, string> = {
      "Full name": "Ada Lovelace",
      "Address line 1": "1 High Street",
      "Town or city": "London",
      Postcode: "SW1A 1AA",
      "Phone number": "07700 900123",
    };
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByRole("textbox", { name: new RegExp(`^${label}`) }), {
        target: { value },
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    await waitFor(() => screen.getByText("Your basket changed."));
    expect(startMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fulfilment: "uk_insured_delivery",
        deliveryAddress: expect.objectContaining({ recipientName: "Ada Lovelace" }),
        saveAddress: true,
      }),
    );
    expect((screen.getByRole("textbox", { name: /^Postcode/ }) as HTMLInputElement).value).toBe(
      "SW1A 1AA",
    );
  });

  it("stops at a changed price, names the line and asks for confirmation", async () => {
    startMock.mockResolvedValue({
      kind: "price_changed",
      changes: [{ lineId: "l1", title: "Warm Basket", previous: "£120.00", current: "£135.00" }],
    });
    vi.mocked(confirmCheckoutPrices).mockResolvedValue({ ok: true });
    renderForm();
    const values: Record<string, string> = {
      "Full name": "Ada Lovelace",
      "Address line 1": "1 High Street",
      "Town or city": "London",
      Postcode: "SW1A 1AA",
      "Phone number": "07700 900123",
    };
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByRole("textbox", { name: new RegExp(`^${label}`) }), {
        target: { value },
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    await waitFor(() => screen.getByText("A price changed before payment"));
    expect(screen.getByText(/Was £120\.00, now £135\.00\./)).toBeTruthy();
    expect(screen.getAllByText("Warm Basket").length).toBeGreaterThan(0);
    // Nothing was opened, and what was typed is kept.
    expect((screen.getByRole("textbox", { name: /^Postcode/ }) as HTMLInputElement).value).toBe(
      "SW1A 1AA",
    );
    fireEvent.click(await screen.findByRole("button", { name: "Confirm new prices" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByText("A price changed before payment")).toBeNull();
  });

  async function reachPriceNotice() {
    startMock.mockResolvedValue({
      kind: "price_changed",
      changes: [{ lineId: "l1", title: "Warm Basket", previous: "£120.00", current: "£135.00" }],
    });
    const view = renderForm();
    const values: Record<string, string> = {
      "Full name": "Ada Lovelace",
      "Address line 1": "1 High Street",
      "Town or city": "London",
      Postcode: "SW1A 1AA",
      "Phone number": "07700 900123",
    };
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByRole("textbox", { name: new RegExp(`^${label}`) }), {
        target: { value },
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    await waitFor(() => screen.getByText("A price changed before payment"));
    // The notice shows before the payment-start transition settles; until then its button reads
    // "Updating prices…". Wait for the confirm button so callers never race that window.
    await screen.findByRole("button", { name: "Confirm new prices" });
    return view;
  }

  it("names the price notice for assistive technology", async () => {
    await reachPriceNotice();
    screen.getByRole("group", { name: "A price changed before payment" });
    expect(screen.getByText(/confirm them, then pay/i)).toBeTruthy();
  });

  it("shows a failed price update inside the notice, not as a payment error", async () => {
    vi.mocked(confirmCheckoutPrices).mockResolvedValue({
      ok: false,
      message: "We could not update the prices. Try again from your basket.",
    });
    await reachPriceNotice();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm new prices" }));
    await waitFor(() => screen.getByText("Prices could not be updated"));
    const group = screen.getByRole("group", { name: "A price changed before payment" });
    expect(group.textContent).toContain("We could not update the prices.");
    expect(screen.queryByText("Payment could not start")).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    // The notice stays, so the shopper can try again once the update transition settles.
    expect(await screen.findByRole("button", { name: "Confirm new prices" })).toBeTruthy();
  });

  it("after confirming, shows the new total and moves focus to the pay button", async () => {
    vi.mocked(confirmCheckoutPrices).mockResolvedValue({ ok: true });
    const view = await reachPriceNotice();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm new prices" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    // The server refresh hands the form the repriced basket.
    view.rerender(
      <CheckoutForm
        basket={{
          ...basket,
          lines: basket.lines.map((line) => ({ ...line, unitPricePence: 13500 })),
          merchandiseSubtotalPence: 13500,
        }}
        deliveryOptions={presentCheckoutDeliveryOptions({
          now: new Date("2026-10-26T10:00:00Z"),
          times: { ukDelivery: null, collection: null },
        })}
        savedAddresses={[]}
        customerEmail="ada@example.test"
        showTermsNotice
        manageAddressesHref={null}
      />,
    );
    expect(screen.getAllByText("£135.00").length).toBeGreaterThan(0);
    expect(screen.getByText(/prices updated/i)).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Continue to secure payment" }),
    );
  });

  function chooseOutsideUk() {
    renderForm();
    fireEvent.click(screen.getByRole("radio", { name: /^Delivery outside the UK/ }));
  }

  function fillAbroad(country = "DE") {
    const values: Record<string, string> = {
      "Full name": "Anna Weber",
      "Address line 1": "Friedrichstrasse 12",
      "Town or city": "Berlin",
      "Postal code": "10117",
      "Phone number": "+49 30 1234567",
    };
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByRole("textbox", { name: new RegExp(`^${label}`) }), {
        target: { value },
      });
    }
    fireEvent.change(screen.getByRole("combobox", { name: /^Country/ }), {
      target: { value: country },
    });
  }

  it("asks for an address abroad and offers a quote, not payment", () => {
    chooseOutsideUk();
    screen.getByRole("heading", { name: "Delivery address outside the UK" });
    expect(screen.getByRole("button", { name: "Ask for a delivery quote" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue to secure payment" })).toBeNull();
    // Said once, plainly: what is quoted, what is held, and who pays duties.
    screen.getByText(/import duties and taxes where you live/);
    expect(screen.queryByText(/not available online/i)).toBeNull();
  });

  it("summarises every missing part, in page order, and sends nothing", () => {
    chooseOutsideUk();
    fireEvent.click(screen.getByRole("button", { name: "Ask for a delivery quote" }));
    const summary = screen.getByRole("alert", { name: "There is a problem" });
    expect(document.activeElement).toBe(summary);
    for (const message of [
      "Enter the full name of the person receiving the delivery",
      "Enter the first line of the address",
      "Enter a town or city",
      "Enter a postal code",
      "Choose the country",
      "Enter a phone number for the courier",
    ]) {
      expect(screen.getByRole("link", { name: message })).toBeTruthy();
    }
    expect(screen.getByRole("combobox", { name: /^Country/ }).getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect(quoteMock).not.toHaveBeenCalled();
  });

  it("sends the request with the address and shows that the print is held", async () => {
    quoteMock.mockResolvedValue({
      kind: "quote_requested",
      orderReference: "LAX-S-10482",
      holdUntil: "2026-11-16T12:00:00.000Z",
      country: "DE",
      regionId: "eu",
    });
    chooseOutsideUk();
    fillAbroad();
    fireEvent.click(screen.getByRole("button", { name: "Ask for a delivery quote" }));
    await waitFor(() =>
      screen.getByRole("heading", { name: "We have your delivery quote request" }),
    );
    expect(quoteMock).toHaveBeenCalledWith(
      expect.objectContaining({
        basketId: basket.basketId,
        deliveryAddress: expect.objectContaining({ country: "DE", city: "Berlin" }),
        deliveryPhone: "+49 30 1234567",
      }),
    );
    screen.getByText("LAX-S-10482");
    screen.getByText("Germany");
    // The one date style, from the hold's end.
    expect(screen.getAllByText("16 November 2026").length).toBeGreaterThan(0);
    expect(document.activeElement?.id).toBe("delivery-quote-sent-heading");
  });

  it("refuses an export-restricted country and suggests collection", async () => {
    quoteMock.mockResolvedValue({ kind: "not_delivered", country: "RU" });
    chooseOutsideUk();
    fillAbroad("RU");
    fireEvent.click(screen.getByRole("button", { name: "Ask for a delivery quote" }));
    await waitFor(() => screen.getByRole("heading", { name: "We cannot deliver to Russia" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Collect from our London gallery instead" }),
    );
    // Back on collection, with the pay button and no leftover refusal.
    screen.getByRole("button", { name: "Continue to secure payment" });
    expect(screen.queryByRole("heading", { name: /We cannot deliver/ })).toBeNull();
  });

  it("shows each address problem the server names, against its field", async () => {
    quoteMock.mockResolvedValue({
      kind: "fields",
      errors: { phone: "Enter a phone number with the country code, like +49 30 1234567" },
    });
    chooseOutsideUk();
    fillAbroad();
    fireEvent.click(screen.getByRole("button", { name: "Ask for a delivery quote" }));
    await waitFor(() =>
      screen.getAllByText("Enter a phone number with the country code, like +49 30 1234567"),
    );
    expect(
      screen.getByRole("textbox", { name: /^Phone number/ }).getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("lists the server's field problems in the summary and gives it focus", async () => {
    quoteMock.mockResolvedValue({
      kind: "fields",
      errors: {
        postcode: "Enter a shorter postal code",
        phone: "Enter a phone number with the country code, like +49 30 1234567",
      },
    });
    chooseOutsideUk();
    fillAbroad();
    fireEvent.click(screen.getByRole("button", { name: "Ask for a delivery quote" }));
    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    await waitFor(() => expect(document.activeElement).toBe(summary));
    expect(
      within(summary)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Enter a shorter postal code",
      "Enter a phone number with the country code, like +49 30 1234567",
    ]);
  });

  it("keeps everything typed when the request fails, with the message beside the button", async () => {
    quoteMock.mockResolvedValue({
      kind: "error",
      message: "You already have delivery quote requests waiting.",
    });
    chooseOutsideUk();
    fillAbroad();
    fireEvent.click(screen.getByRole("button", { name: "Ask for a delivery quote" }));
    await waitFor(() => screen.getByText("You already have delivery quote requests waiting."));
    expect((screen.getByRole("textbox", { name: /^Town or city/ }) as HTMLInputElement).value).toBe(
      "Berlin",
    );
  });

  it("lists the fields with problems and keeps each message under its field", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    const summary = screen.getByRole("alert", { name: "There is a problem" });
    const links = summary.querySelectorAll("a");
    expect(links.length).toBeGreaterThan(1);
    for (const link of links) {
      const field = document.getElementById(link.getAttribute("href")?.slice(1) ?? "");
      expect(field?.getAttribute("aria-invalid")).toBe("true");
      expect(document.body.textContent).toContain(link.textContent ?? "");
    }
  });

  it("shows a one-field form's problem under the field only, with no summary", () => {
    renderForm({ email: "guest@example.test" });
    fireEvent.click(screen.getByRole("radio", { name: /Collect/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    expect(screen.queryByRole("alert", { name: "There is a problem" })).toBeNull();
    expect(screen.getByRole("textbox", { name: /Full name/ }).getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect(startMock).not.toHaveBeenCalled();
  });

  it("moves focus to the Full name field after a failed guest collection submit", () => {
    renderForm({ email: "guest@example.test" });
    fireEvent.click(screen.getByRole("radio", { name: /Collect/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    const name = screen.getByRole("textbox", { name: /Full name/ });
    expect(document.activeElement).toBe(name);
    expect(name.getAttribute("aria-describedby")).toContain("checkout-contact-name-error");
    expect(screen.getByText("Enter your full name")).toBeTruthy();
    expect(screen.queryByRole("alert", { name: "There is a problem" })).toBeNull();
  });

  it("announces the one-field error when the field already had focus", () => {
    renderForm({ email: "guest@example.test" });
    fireEvent.click(screen.getByRole("radio", { name: /Collect/ }));
    screen.getByRole("textbox", { name: /Full name/ }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Full name/ }));
    expect(screen.getByRole("alert").textContent).toContain("Enter your full name");
  });

  it("gives the summary focus on submit, and a summary link moves focus to its field", () => {
    // jsdom has no CSS.escape, which the summary's links use to find their label.
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    const summary = screen.getByRole("alert", { name: "There is a problem" });
    expect(document.activeElement).toBe(summary);
    fireEvent.click(within(summary).getByRole("link", { name: "Enter a town or city" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /^Town or city/ }));
  });

  it("shows the summary at exactly two fields: a saved address with no phone", () => {
    renderForm(undefined, [savedHome]);
    fireEvent.click(screen.getByRole("button", { name: "Continue to secure payment" }));
    const summary = screen.getByRole("alert", { name: "There is a problem" });
    expect(document.activeElement).toBe(summary);
    const links = within(summary).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Enter a phone number for the courier"]);
    expect(
      screen.getByRole("textbox", { name: /^Phone number/ }).getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("leaves UK checkout exactly as it was: UK delivery is the starting choice", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Continue to secure payment" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: /^Country/ })).toBeNull();
  });

  it("keeps the order total in a sticky bar for phones", () => {
    const { container } = renderForm();
    expect(container.querySelector(".shop-checkout__layout--with-bar")).not.toBeNull();
    const bar = screen.getByTestId("marketing-sticky-action-bar");
    expect(bar.getAttribute("aria-label")).toBe("Order total");
    expect(bar.textContent).toContain("Total");
    expect(bar.textContent).toContain("£");
    expect(screen.getByRole("link", { name: "Review and pay" }).getAttribute("href")).toBe(
      "#checkout-summary-heading",
    );
  });
});

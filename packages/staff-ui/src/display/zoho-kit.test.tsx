import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StaffAccessProvider } from "../access/staff-access.js";
import { StaffTooltipProvider } from "../primitives/menu.js";
import { CatalogueChanges } from "./catalogue-changes.js";
import { ConflictCard } from "./conflict-card.js";
import { HoldCard, type HoldReason } from "./hold-card.js";
import {
  FromZohoSection,
  OPEN_IN_ZOHO_HINT,
  OpenInZohoButton,
  openInZohoState,
} from "./open-in-zoho.js";
import { SourcedField } from "./sourced-field.js";

const HREF = "https://crm.zoho.eu/crm/org1/tab/Print_Products/123";

describe("openInZohoState", () => {
  it("is loading while the link is read, then ready, missing or without an address", () => {
    expect(openInZohoState({ recordId: "123", href: HREF, loading: true })).toEqual({
      kind: "loading",
    });
    expect(openInZohoState({ recordId: "123", href: HREF })).toEqual({ kind: "ready", href: HREF });
    expect(openInZohoState({ recordId: null, href: null })).toEqual({ kind: "not_in_zoho" });
    expect(openInZohoState({ recordId: "  ", href: HREF })).toEqual({ kind: "not_in_zoho" });
    expect(openInZohoState({ recordId: "123", href: null })).toEqual({
      kind: "no_link",
      recordId: "123",
    });
  });
});

describe("OpenInZohoButton", () => {
  it("opens the Zoho record in a new tab, named Open in Zoho", () => {
    render(<OpenInZohoButton state={{ kind: "ready", href: HREF }} />);
    const link = screen.getByRole("link", { name: /^Open in Zoho/ });
    expect(link).toHaveAttribute("href", HREF);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByText(/Edit in Zoho/)).toBeNull();
    expect(OPEN_IN_ZOHO_HINT).toBe("Opens the record in Zoho CRM (needs a Zoho login)");
  });

  it("is drawn disabled at full size while the link loads", () => {
    render(<OpenInZohoButton state={{ kind: "loading" }} />);
    const button = screen.getByRole("button", { name: "Open in Zoho" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("is not drawn when there is no Zoho record yet", () => {
    const { container } = render(<OpenInZohoButton state={{ kind: "not_in_zoho" }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the record id with a copy button when the address cannot be built", () => {
    render(<OpenInZohoButton state={{ kind: "no_link", recordId: "5725767000001" }} />);
    expect(screen.getByText("5725767000001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy Zoho record ID" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("FromZohoSection", () => {
  it("groups read-only Zoho values under Catalogue with Open in Zoho", () => {
    render(
      <FromZohoSection zoho={{ kind: "ready", href: HREF }}>
        <SourcedField label="Edition size" source="From Zoho">
          24
        </SourcedField>
      </FromZohoSection>,
    );
    const section = screen.getByRole("heading", { name: "Catalogue" }).closest("section");
    expect(section).not.toBeNull();
    const inSection = within(section as HTMLElement);
    expect(inSection.getByText("Edited in Zoho and kept up to date here.")).toBeInTheDocument();
    expect(inSection.getByRole("link", { name: /Open in Zoho/ })).toBeInTheDocument();
    expect(inSection.queryByRole("textbox")).toBeNull();
  });

  it("says Not in Zoho yet where the button would be", () => {
    render(
      <FromZohoSection zoho={{ kind: "not_in_zoho" }}>
        <p>values</p>
      </FromZohoSection>,
    );
    expect(screen.getByText("Not in Zoho yet")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

const holds: HoldReason[] = [
  {
    id: "size",
    field: "Total_Edition_Quantity",
    message:
      "Edition size 20 is below the 24 numbers already allocated. LAX keeps 25. Change Total_Edition_Quantity to 24 or more.",
    zohoValue: "20",
    laxValue: "25",
    waitsFor: "zoho_edit",
    openedAt: "2026-11-20T10:00:00.000Z",
  },
  {
    id: "frame",
    field: "Frames_Offered",
    message: "FRN was removed while a basket uses it. LAX keeps offering it to that basket only.",
    waitsFor: "basket_closed",
    openedAt: "2026-11-21T10:00:00.000Z",
  },
  {
    id: "original",
    field: "Linked_Original_Artwork",
    message: "The original is not in LAX yet.",
    waitsFor: "original_in_register",
    openedAt: "2026-11-22T10:00:00.000Z",
  },
];

describe("HoldCard", () => {
  it("lists every open reason with its Zoho field, and offers only Open in Zoho", () => {
    render(<HoldCard holds={holds} zoho={{ kind: "ready", href: HREF }} />);
    expect(screen.getByText("Held: LAX is still using its earlier values")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "3 reasons" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(rows[0] as HTMLElement).getByText("Total_Edition_Quantity")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText("20")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText("25")).toBeInTheDocument();
    expect(screen.getByText("Clears by itself when the basket closes.")).toBeInTheDocument();
    expect(
      screen.getByText("Clears by itself when the original arrives from Zoho."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open in Zoho/ })).toHaveAttribute("href", HREF);
    // No decision to make in LAX: no accept or keep.
    expect(screen.queryByRole("button", { name: /Accept|Keep/ })).toBeNull();
    // Held since the oldest reason.
    expect(screen.getByText("Held since", { exact: false }).querySelector("time")).toHaveAttribute(
      "datetime",
      "2026-11-20T10:00:00.000Z",
    );
  });

  it("renders nothing with no open hold", () => {
    const { container } = render(<HoldCard holds={[]} zoho={{ kind: "loading" }} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("ConflictCard", () => {
  const base = {
    fieldLabel: "Stock code",
    zohoValue: "LAX-ORI-MP-GAC-24-0002",
    laxValue: "LAX-ORI-MP-GAC-24-0001",
    zohoModifiedAt: "2026-11-20T10:00:00.000Z",
    requires: "artwork_register.review",
  };

  it("offers Keep LAX value only, with why, for a code LAX issued", () => {
    const onChoose = vi.fn();
    render(
      <StaffTooltipProvider>
        <StaffAccessProvider access={{ can: () => true, roleLabel: "Administrator" }}>
          <ConflictCard
            {...base}
            canAcceptZoho={false}
            setInLaxLine="LAX issued this code, so it stays."
            onChoose={onChoose}
          />
        </StaffAccessProvider>
      </StaffTooltipProvider>,
    );
    expect(screen.getByRole("heading", { name: "Needs a decision: stock code" })).toBeVisible();
    expect(screen.getByText("LAX issued this code, so it stays.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept Zoho value" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Keep LAX value" }));
    expect(onChoose).toHaveBeenCalledWith("kept_lax");
  });

  it("shows who can decide instead of the buttons", () => {
    render(
      <StaffTooltipProvider>
        <StaffAccessProvider access={{ can: () => false, roleLabel: "Viewer" }}>
          <ConflictCard {...base} canAcceptZoho onChoose={() => {}} />
        </StaffAccessProvider>
      </StaffTooltipProvider>,
    );
    expect(
      screen.getByText("Administrators and catalogue editors can decide this."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("CatalogueChanges", () => {
  const change = {
    key: "lax_art",
    name: "lax.art listing",
    nowHeading: "lax.art now",
    draft: true,
    canUpdate: true,
    rows: [
      { id: "title", label: "Title", before: "Tidal IV", after: "Tidal V", changes: true },
      { id: "year", label: "Year", before: "2024", after: "2024", changes: false },
    ],
  };

  it("says what differs and keeps the difference on screen when an update fails", async () => {
    const onUpdate = vi.fn().mockResolvedValueOnce("Zoho could not be reached.");
    render(<CatalogueChanges changes={[change]} permitted onUpdate={onUpdate} />);
    expect(screen.getByText(/Zoho has a different title/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Update from Zoho" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Zoho could not"));
    expect(onUpdate).toHaveBeenCalledWith("lax_art");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("has no update button for people who may not update", () => {
    render(<CatalogueChanges changes={[change]} permitted={false} onUpdate={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

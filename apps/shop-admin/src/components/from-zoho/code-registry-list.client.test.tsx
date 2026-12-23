// @vitest-environment jsdom
import { laxStaffAccess } from "@/server/domain/lax-staff-access";
import type { AdminCodeRegistry } from "@auction/shop-contracts";
import { StaffAccessProvider, StaffTooltipProvider } from "@auction/staff-ui";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const addArtistCode = vi.fn();
const addCollectionCode = vi.fn();
const addMakerCode = vi.fn();
const push = vi.fn();

vi.mock("@/server/application/admin-code-registry-actions.server", () => ({
  addArtistCode,
  addCollectionCode,
  addMakerCode,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/from-zoho",
  useSearchParams: () => new URLSearchParams("tab=codes"),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));
vi.mock("@auction/ui/components/popover", async () =>
  (await import("@/test/radix-stubs")).popoverStub(),
);
vi.mock("@auction/ui/components/dropdown-menu", async () =>
  (await import("@/test/radix-stubs")).dropdownMenuStub(),
);

const { installLayoutStubs } = await import("@/test/radix-stubs");
installLayoutStubs();
const { CodeRegistryList } = await import("./code-registry-list.client");

const ADMIN = ["artwork_register.read", "artwork_code_registry.manage"];
const READ_ONLY = ["artwork_register.read"];

const REGISTRY: AdminCodeRegistry = {
  artists: [
    { code: "MP", name: "Mia Park", zohoArtistId: "z-1", addedAt: "2026-11-20T09:00:00.000Z" },
  ],
  collections: [
    {
      artistCode: "MP",
      artistName: "Mia Park",
      code: "GAC",
      name: "Garden at Chelsea",
      addedAt: "2026-11-20T09:00:00.000Z",
    },
  ],
  makers: [],
  uncodedArtists: [
    { zohoArtistId: "z-2", name: "Noor Ali" },
    { zohoArtistId: "z-3", name: "Sam Okafor" },
  ],
};

function show(
  kind: "artists" | "collections" | "makers",
  capabilities = ADMIN,
  registry = REGISTRY,
) {
  return render(
    <StaffTooltipProvider>
      <StaffAccessProvider access={laxStaffAccess(capabilities, "Administrator")}>
        <CodeRegistryList
          query={{ tab: "codes", ...(kind === "artists" ? {} : { codes: kind }) }}
          counts={{ new: 0, decisions: 0 }}
          kind={kind}
          registry={registry}
        />
      </StaffAccessProvider>
    </StaffTooltipProvider>,
  );
}

describe("From Zoho › Codes", () => {
  beforeEach(() => {
    for (const fn of [addArtistCode, addCollectionCode, addMakerCode, push]) fn.mockReset();
  });

  it("lists the artist codes with no way to rename or remove one", () => {
    show("artists");
    expect(screen.getByRole("link", { name: "Codes" })).toHaveAttribute("aria-current", "page");
    const table = screen.getByRole("table", { name: "Artists codes" });
    expect(within(table).getByText("MP")).toBeInTheDocument();
    expect(within(table).getByText("Mia Park")).toBeInTheDocument();
    // A registry entry is permanent: its date always carries the year.
    expect(within(table).getAllByText("Fri 20 Nov 2026")[0]).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Actions for/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Edit|Rename|Remove|Delete/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Add artist code" })).toBeInTheDocument();
  });

  it("shows the collections under their artist, and switches registry by URL", () => {
    show("collections");
    const table = screen.getByRole("table", { name: "Collections codes" });
    expect(within(table).getAllByText("Garden at Chelsea")[0]).toBeInTheDocument();
    expect(within(table).getAllByText("Mia Park (MP)")[0]).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Makers" }));
    expect(push).toHaveBeenCalledWith("/from-zoho?tab=codes&codes=makers", { scroll: false });
  });

  it("has no Add for people who are not Administrators, and says who adds", () => {
    show("makers", READ_ONLY);
    expect(screen.queryByRole("button", { name: "Add maker code" })).toBeNull();
    expect(screen.getByText("An Administrator adds maker codes. They appear here.")).toBeVisible();
  });

  it("checks what is missing on submit, then shows the API's refusal beside Code", async () => {
    addMakerCode.mockResolvedValueOnce({
      ok: false,
      kind: "validation",
      message: "GEN is kept for items with no maker.",
      issues: [{ field: "code", message: "GEN is kept for items with no maker." }],
    });
    show("makers");
    fireEvent.click(screen.getAllByRole("button", { name: "Add maker code" })[0] as HTMLElement);
    const dialog = within(await screen.findByRole("dialog", { name: "Add maker code" }));
    fireEvent.click(dialog.getByRole("button", { name: "Add maker code" }));
    expect(await dialog.findByText("Code: Enter the code.")).toBeInTheDocument();
    expect(dialog.getByText("Name: Enter the name.")).toBeInTheDocument();
    expect(addMakerCode).not.toHaveBeenCalled();

    fireEvent.change(dialog.getByLabelText("Code"), { target: { value: "gen" } });
    expect(dialog.getByLabelText("Code")).toHaveValue("GEN");
    fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Generic" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add maker code" }));
    await waitFor(() => expect(addMakerCode).toHaveBeenCalledOnce());
    expect(addMakerCode.mock.calls[0]?.[0]).toMatchObject({ code: "GEN", name: "Generic" });
    expect(await dialog.findByText("Code: GEN is kept for items with no maker.")).toBeVisible();
  });

  it("adds an artist code by choosing an artist from Zoho with no code yet", async () => {
    addArtistCode.mockResolvedValueOnce({ ok: true, data: { registry: REGISTRY } });
    show("artists");
    fireEvent.click(screen.getByRole("button", { name: "Add artist code" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add artist code" }));
    expect(dialog.queryByLabelText("Name")).toBeNull();
    fireEvent.click(dialog.getByRole("combobox"));
    // A long list of artists: staff type to find one.
    fireEvent.change(await screen.findByPlaceholderText("Search artists"), {
      target: { value: "noor" },
    });
    expect(screen.queryByRole("option", { name: "Sam Okafor" })).toBeNull();
    fireEvent.click(await screen.findByRole("option", { name: "Noor Ali" }));
    fireEvent.change(dialog.getByLabelText("Code"), { target: { value: "na" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add artist code" }));
    await waitFor(() =>
      expect(addArtistCode).toHaveBeenCalledWith(
        expect.objectContaining({ zohoArtistId: "z-2", code: "NA" }),
      ),
    );
  });

  it("searches a registry by code or name, with a chip to clear it", async () => {
    const many: AdminCodeRegistry = {
      ...REGISTRY,
      makers: [
        { code: "ROL", name: "Rolex", addedAt: "2026-11-20T09:00:00.000Z" },
        { code: "CAR", name: "Cartier", addedAt: "2026-11-20T09:00:00.000Z" },
      ],
    };
    show("makers", ADMIN, many);
    const table = () => screen.getByRole("table", { name: "Makers codes" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search makers" }), {
      target: { value: "cart" },
    });
    await waitFor(() => expect(within(table()).queryByText("Rolex")).toBeNull());
    expect(within(table()).getAllByText("Cartier")[0]).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search makers" }), {
      target: { value: "rol" },
    });
    await waitFor(() => expect(within(table()).queryByText("Cartier")).toBeNull());
    expect(within(table()).getAllByText("Rolex")[0]).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Search: rol/ }));
    await waitFor(() => expect(within(table()).getAllByText("Cartier")[0]).toBeInTheDocument());
  });

  it("offers no collection until an artist has a code", () => {
    show("collections", ADMIN, { ...REGISTRY, artists: [], collections: [] });
    const add = screen.getAllByRole("button", { name: "Add collection code" })[0] as HTMLElement;
    expect(add).toHaveAttribute("aria-disabled", "true");
  });
});

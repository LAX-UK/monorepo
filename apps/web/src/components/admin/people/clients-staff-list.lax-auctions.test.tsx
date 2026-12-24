import { BidStaffAccessProvider } from "@/components/admin/access/bid-staff-access-provider";
import type { ClientsStaffRow } from "@/lib/admin/people/clients-staff-list.vm";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClientsStaffList } from "./clients-staff-list";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/clients",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/admin/saved-views-port", () => ({
  createSavedViewsPort: () => ({
    list: async () => [],
    create: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
    reorder: vi.fn(),
  }),
}));
vi.mock("@/components/exports/export-button", () => ({ ExportButton: () => null }));

beforeEach(() => push.mockReset());

const person = (
  id: string,
  name: string,
  over: Partial<ClientsStaffRow> = {},
): ClientsStaffRow => ({
  id,
  name,
  email: `${id}@example.test`,
  account: { label: "Active", tone: "success" },
  identity: { label: "Verified", tone: "success" },
  emailVerified: true,
  twoFactor: false,
  persona: "Individual",
  mobile: null,
  joinedAt: "2027-02-25T21:06:00.000Z",
  identityVerifiedAt: null,
  role: "client",
  staffRole: null,
  staffRoles: [],
  suspended: false,
  holdsLaxAdminRole: false,
  laxJoinedAt: null,
  laxFirstSignedInAt: null,
  href: `/admin/clients/${id}`,
  ...over,
});

const joined = person("joined", "Test Joiner", {
  laxJoinedAt: "2027-02-25T21:06:00.000Z",
  laxFirstSignedInAt: "2027-02-25T21:09:00.000Z",
});
const existing = person("existing", "Test Existing", {
  joinedAt: "2024-05-02T10:00:00.000Z",
  laxFirstSignedInAt: "2027-02-24T09:30:00.000Z",
});
const unfinished = person("unfinished", "Test Unfinished", {
  laxJoinedAt: "2027-02-25T22:00:00.000Z",
});
const unrecorded = person("none", "Test Nothing");

const RECORDING = { recordedFrom: "2027-01-11T00:00:00.000Z" };

function renderList(
  props: {
    laxAuctions?: { recordedFrom: string } | null;
    search?: Record<string, string>;
    rows?: ClientsStaffRow[];
    canModerate?: boolean;
  } = {},
) {
  return render(
    <StaffTooltipProvider>
      <BidStaffAccessProvider platformRole="staff" staffRoles={["client_services"]}>
        <ClientsStaffList
          rows={props.rows ?? [joined, existing, unfinished, unrecorded]}
          search={props.search ?? {}}
          counts={{ total: 4, active: 4, suspended: 0 }}
          filterChips={[]}
          pageSize={50}
          pagination={null}
          canModerate={props.canModerate ?? false}
          canModerateStaff={false}
          canManageRoles={false}
          exportFilters={{}}
          loadError={null}
          filtered={false}
          {...(props.laxAuctions !== undefined ? { laxAuctions: props.laxAuctions } : {})}
        />
      </BidStaffAccessProvider>
    </StaffTooltipProvider>,
  );
}

function openFilters() {
  fireEvent.click(screen.getAllByRole("button", { name: /^Filter/ })[0] as HTMLElement);
  return screen.getByRole("dialog");
}

describe("Clients list with LAX Auctions recorded", () => {
  it("shows the first sign-in column, sortable, with the joined fact under the date", () => {
    renderList({ laxAuctions: RECORDING });
    expect(screen.getByRole("button", { name: /First LAX Auctions sign-in/ })).toBeTruthy();
    // Joined there: the date it sorts by, and the fact under it.
    const cellsSaying = (text: string) =>
      Array.from(document.querySelectorAll("td")).filter((td) => td.textContent?.includes(text));
    expect(cellsSaying("Joined via LAX Auctions")).toHaveLength(2);
    // An existing account that signed in: a date and no joined fact.
    expect(document.querySelector('time[datetime="2027-02-24T09:30:00.000Z"]')).not.toBeNull();
    // Joined but not finished: "Not yet".
    expect(screen.getByText("Not yet")).toBeTruthy();
    // Nothing recorded: a dash that reads "Not recorded".
    expect(screen.getByText("Not recorded")).toBeTruthy();
  });

  it("puts the column between Two-step and Joined", () => {
    renderList({ laxAuctions: RECORDING });
    const headers = Array.from(document.querySelectorAll("th")).map((h) => h.textContent?.trim());
    const first = headers.findIndex((h) => h?.startsWith("First LAX Auctions sign-in"));
    const joinedAt = headers.findIndex((h) => h?.startsWith("Joined"));
    expect(first).toBeGreaterThan(-1);
    expect(first).toBe(joinedAt - 1);
  });

  it("adds the LAX Auctions filter section after Signed up as, and the range after Joined", () => {
    renderList({ laxAuctions: RECORDING });
    const dialog = openFilters();
    const labels = within(dialog)
      .getAllByRole("group")
      .map((g) => g.getAttribute("aria-label") ?? g.querySelector("legend")?.textContent);
    const order = ["Signed up as", "LAX Auctions", "Joined", "First LAX Auctions sign-in"];
    const positions = order.map((label) => labels.findIndex((l) => l?.startsWith(label) ?? false));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    for (const option of [
      "Joined via LAX Auctions",
      "Existing accounts, first sign-in",
      "Any LAX Auctions sign-in",
      "No sign-in yet",
    ]) {
      expect(within(dialog).getByRole("radio", { name: option })).toBeTruthy();
    }
    expect(within(dialog).getByText(/^LAX Auctions recorded from Mon 11 Jan/)).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "This week" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "This month" })).toBeTruthy();
  });

  it("applies the chosen option to the URL, keeping the other filters", () => {
    renderList({ laxAuctions: RECORDING, search: { persona: "individual" } });
    const dialog = openFilters();
    fireEvent.click(
      within(dialog).getByRole("radio", { name: "Existing accounts, first sign-in" }),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: /^Apply/ }));
    const href = push.mock.calls.at(-1)?.[0] as string;
    const params = new URL(href, "http://x").searchParams;
    expect(params.get("laxAuctions")).toBe("existing");
    expect(params.get("persona")).toBe("individual");
  });

  it("offers the 'Joined via LAX Auctions' team view", () => {
    renderList({ laxAuctions: RECORDING });
    const views = screen.getAllByText("Joined via LAX Auctions");
    expect(views.length).toBeGreaterThan(0);
  });

  it("stacks phone rows with the first sign-in line and the joined line", () => {
    renderList({ laxAuctions: RECORDING });
    const text = Array.from(document.querySelectorAll('[data-mobile-slot="detail"]'))
      .map((n) => n.textContent)
      .join("|");
    expect(text).toContain("First LAX Auctions sign-in");
    expect(text).toContain("No LAX Auctions sign-in yet");
    const metaText = Array.from(document.querySelectorAll('[data-mobile-slot="meta"]'))
      .map((n) => n.textContent)
      .join("|");
    expect(metaText).toContain("via LAX Auctions");
  });

  it("reads 'Joined <date>' on every phone row, 'via LAX Auctions' only where it joined there", () => {
    renderList({ laxAuctions: RECORDING });
    const lines = Array.from(document.querySelectorAll('[data-mobile-slot="meta"]')).map(
      (n) => n.textContent ?? "",
    );
    expect(lines).toHaveLength(4);
    for (const line of lines) expect(line).toMatch(/Verified\s*Joined \w{3} \d{1,2} \w{3}/);
    // The gap between meta items separates them; no "·" can start or end a wrapped line.
    for (const line of lines) expect(line).not.toContain("·");
    expect(lines.filter((line) => line.includes("via LAX Auctions"))).toHaveLength(2);
  });
});

describe("Clients list without LAX Auctions", () => {
  it("shows no column, section, range or team view before recording starts", () => {
    renderList({ laxAuctions: null });
    expect(screen.queryByText(/First LAX Auctions sign-in/)).toBeNull();
    expect(screen.queryByText("Joined via LAX Auctions")).toBeNull();
    const dialog = openFilters();
    expect(within(dialog).queryByText("LAX Auctions")).toBeNull();
    expect(within(dialog).queryByText(/First LAX Auctions sign-in/)).toBeNull();
    expect(within(dialog).queryByText(/recorded from/)).toBeNull();
  });

  it("keeps a link's own LAX Auctions filter when the sheet applies", () => {
    renderList({ laxAuctions: null, search: { laxAuctions: "joined" } });
    const dialog = openFilters();
    fireEvent.click(within(dialog).getByRole("button", { name: /^Apply/ }));
    const href = push.mock.calls.at(-1)?.[0] as string;
    expect(new URL(href, "http://x").searchParams.get("laxAuctions")).toBe("joined");
  });

  it("is the same list when the viewer cannot moderate (read-only): the facts show, no row actions", () => {
    renderList({ laxAuctions: RECORDING, canModerate: false });
    expect(screen.getByRole("button", { name: /First LAX Auctions sign-in/ })).toBeTruthy();
    expect(screen.queryAllByLabelText("Select row 1")).toHaveLength(0);
  });
});

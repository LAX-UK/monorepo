import { HomePagePreviewSection } from "@/components/admin/home-page/home-page-preview";
import type { HomePagePreview, PreviewBlock } from "@/lib/admin/home-page/home-page-preview";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const block = (
  over: Partial<PreviewBlock> & Pick<PreviewBlock, "id" | "heading">,
): PreviewBlock => ({
  shown: true,
  summary: null,
  note: null,
  lots: [],
  saleRows: [],
  sales: [],
  missing: [],
  warnings: [],
  ...over,
});

const lot = (
  n: number,
  origin: PreviewBlock["lots"][number]["origin"],
  image: string | null = "a.jpg",
) => ({
  lotId: `l${n}`,
  lotNumber: n,
  title: `Work ${n}`,
  image,
  saleId: "s1",
  saleTitle: "Winter Evening",
  origin,
});

const preview = (over: Partial<HomePagePreview> = {}): HomePagePreview => ({
  builtAt: "2026-12-23T14:32:00.000Z",
  state: "live",
  salesReadFailed: false,
  noLotSections: false,
  blocks: [
    block({
      id: "cover",
      heading: "Cover",
      sales: [{ saleId: "s1", title: "Winter Evening" }],
      saleRows: [
        {
          saleId: "s1",
          slide: 1,
          title: "Winter Evening",
          line: "Live",
          lot: lot(12, { kind: "featured", rank: 2 }),
          picture: null,
        },
      ],
    }),
    block({
      id: "bidNow",
      heading: "Bid now",
      lots: [lot(3, { kind: "catalogue" }, null), lot(4, { kind: "balance" })],
      sales: [
        { saleId: "s1", title: "Winter Evening", turn: 1, pinned: 1 },
        { saleId: "s2", title: "Motor Cars", turn: 2 },
      ],
      missing: [
        {
          saleId: "s1",
          saleTitle: "Winter Evening",
          lotId: "x",
          rank: 3,
          reason: { kind: "claimed", by: "cover" },
        },
      ],
      warnings: [
        {
          saleId: "s1",
          title: "Winter Evening",
          lines: ["Lot 5 · Work 5: No photo. Add one so it can show."],
        },
      ],
    }),
    block({
      id: "comingUp",
      heading: "Coming up",
      sales: [{ saleId: "s3", title: "Spring Modern" }],
      saleRows: [
        {
          saleId: "s3",
          title: "Spring Modern",
          line: "Sun 13 Dec, 10:00 GMT",
          lot: null,
          picture: "Picture: the sale's cover.",
        },
      ],
    }),
    block({
      id: "forYou",
      heading: "For you",
      summary: "Shown to signed-in buyers, different for each person. Not previewed.",
    }),
    block({
      id: "artists",
      heading: "Artists",
      shown: false,
      summary: "Not shown: nothing to show",
    }),
  ],
  ...over,
});

const renderSection = (
  result: Parameters<typeof HomePagePreviewSection>[0]["result"],
  canEdit = true,
) =>
  render(
    <StaffTooltipProvider>
      <HomePagePreviewSection result={result} canEdit={canEdit} />
    </StaffTooltipProvider>,
  );

describe("HomePagePreviewSection", () => {
  it("shows the title, the state, each lot with its origin, and Refresh", () => {
    renderSection({ ok: true, preview: preview() });
    expect(
      screen.getByRole("heading", { name: "What the home page shows now" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Home page state: Live/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
    expect(screen.getByText("Lot 12 · Work 12")).toBeInTheDocument();
    expect(screen.getByText("Winter Evening · featured #2")).toBeInTheDocument();
    expect(screen.getByText("Winter Evening · picked for department balance")).toBeInTheDocument();
    expect(screen.getByText("Turns: Winter Evening (pinned 1), Motor Cars")).toBeInTheDocument();
    expect(screen.getByText("Featured #3 is on the cover")).toBeInTheDocument();
    expect(
      screen.getByText("Lot 5 · Work 5: No photo. Add one so it can show."),
    ).toBeInTheDocument();
    expect(screen.getByText("Picture: the sale's cover.")).toBeInTheDocument();
    expect(screen.getByText("Not shown: nothing to show")).toBeInTheDocument();
    expect(
      screen.getByText("Shown to signed-in buyers, different for each person. Not previewed."),
    ).toBeInTheDocument();
    // The cover row says which slide it is.
    expect(screen.getByText("Slide 1")).toBeInTheDocument();
  });

  it("names the sale of each line in a block with several sales", () => {
    renderSection({
      ok: true,
      preview: preview({
        blocks: [
          block({
            id: "bidNow",
            heading: "Bid now",
            sales: [
              { saleId: "s1", title: "Winter Evening", turn: 1 },
              { saleId: "s2", title: "Motor Cars", turn: 2 },
            ],
            missing: [
              {
                saleId: "s1",
                saleTitle: "Winter Evening",
                lotId: "a",
                rank: 1,
                reason: { kind: "claimed", by: "cover" },
              },
              {
                saleId: "s2",
                saleTitle: "Motor Cars",
                lotId: "b",
                rank: 2,
                reason: { kind: "rowTrim" },
              },
            ],
          }),
        ],
      }),
    });
    const bidNow = within(document.querySelector('[data-preview-block="bidNow"]') as HTMLElement);
    const winter = bidNow.getByText("Featured #1 is on the cover").closest("div") as HTMLElement;
    expect(within(winter).getByText("Winter Evening")).toBeInTheDocument();
    const cars = bidNow
      .getByText("Featured #2 was left out to make whole rows of 4")
      .closest("div") as HTMLElement;
    expect(within(cars).getByText("Motor Cars")).toBeInTheDocument();
  });

  it("shows the title and the link of a sale behind the first 4", () => {
    renderSection({
      ok: true,
      preview: preview({
        blocks: [
          block({
            id: "bidNow",
            heading: "Bid now",
            sales: [
              { saleId: "s1", title: "Winter Evening", turn: 1 },
              { saleId: "s5", title: "Sale e", turn: 5, behind: true },
            ],
            missing: [
              {
                saleId: "s5",
                saleTitle: "Sale e",
                lotId: "e-3",
                rank: 1,
                reason: { kind: "saleNotReached", turn: 5 },
              },
            ],
          }),
        ],
      }),
    });
    expect(
      screen.getByText("Sale e is 5th in turn order; only the first 4 sales give lots."),
    ).toBeInTheDocument();
    expect(screen.getByText("Turns: Winter Evening")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Edit featured lots · Sale e/ });
    expect(link.getAttribute("href")).toBe("/admin/sales/s5/cover#featured-lots");
  });

  it("titles a note by its sale when the block has several sales but only one has a note", () => {
    renderSection({
      ok: true,
      preview: preview({
        blocks: [
          block({
            id: "bidNow",
            heading: "Bid now",
            sales: [
              { saleId: "s1", title: "Winter Evening", turn: 1 },
              { saleId: "s2", title: "Motor Cars", turn: 2 },
            ],
            warnings: [
              {
                saleId: "s2",
                title: "Motor Cars",
                lines: ["Lot 5 · Work 5: No photo. Add one so it can show."],
              },
            ],
          }),
        ],
      }),
    });
    const note = screen.getByText("Lot 5 · Work 5: No photo. Add one so it can show.");
    const group = note.closest("div") as HTMLElement;
    expect(within(group).getByText("Motor Cars")).toBeInTheDocument();
    expect(screen.queryAllByText("Winter Evening")).toHaveLength(0);
  });

  it("links each sale to its featured lots, and says Edit or View by permission", () => {
    const { unmount } = renderSection({ ok: true, preview: preview() });
    const edit = screen.getAllByRole("link", { name: /Edit featured lots/ });
    expect(edit.map((link) => link.getAttribute("href"))).toContain(
      "/admin/sales/s2/cover#featured-lots",
    );
    unmount();
    renderSection({ ok: true, preview: preview() }, false);
    expect(screen.queryByRole("link", { name: /Edit featured lots/ })).toBeNull();
    expect(screen.getAllByRole("link", { name: /View featured lots/ }).length).toBeGreaterThan(0);
  });

  it("has no inputs", () => {
    const { container } = renderSection({ ok: true, preview: preview() });
    expect(container.querySelectorAll("input, select, textarea")).toHaveLength(0);
  });

  it("warns when some sales could not be read", () => {
    renderSection({ ok: true, preview: preview({ salesReadFailed: true }) });
    expect(
      screen.getByText(
        "Some sales could not be read, so the home page shows its plain cover. Try Refresh in a minute.",
      ),
    ).toBeInTheDocument();
  });

  it("says the home page is between seasons when no lot section shows", () => {
    const { container } = renderSection({
      ok: true,
      preview: preview({ state: "betweenSeasons", noLotSections: true }),
    });
    const line = screen.getByText("No lot sections show now. The home page is between seasons.");
    expect(line).toBeInTheDocument();
    // It sits directly after the cover block.
    expect(line.previousElementSibling).toBe(
      container.querySelector('[data-preview-block="cover"]'),
    );
  });

  it("shows an inline warning with Try again when the preview failed", () => {
    renderSection({ ok: false, preview: null });
    expect(
      screen.getByText("The preview could not be built. The home page itself is not affected."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

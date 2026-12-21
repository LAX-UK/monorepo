import type {
  HomeTodayCollectionRow,
  HomeTodayDisputeRow,
  HomeTodaySaleRow,
  IAdminHomeTodayReader,
} from "@auction/persistence/interfaces";
import { homeTodaySchema } from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import { AdminHomeTodayService } from "./admin-home-today.service.js";

const sale = (patch: Partial<HomeTodaySaleRow> = {}): HomeTodaySaleRow => ({
  saleId: "sale-1",
  title: "Vintage Watches",
  department: "watches-clocks",
  startTime: new Date("2026-12-21T10:00:00Z"),
  endTime: new Date("2026-12-22T18:00:00Z"),
  firstLotClosesAt: null,
  live: false,
  telephoneBookings: 0,
  ...patch,
});

function build(
  data: {
    sales?: HomeTodaySaleRow[];
    collections?: HomeTodayCollectionRow[];
    disputes?: HomeTodayDisputeRow[];
  } = {},
  now = new Date("2026-12-21T09:30:00Z"),
) {
  const reader = {
    sales: vi.fn(async () => data.sales ?? []),
    collections: vi.fn(async () => data.collections ?? []),
    disputesDue: vi.fn(async () => data.disputes ?? []),
  } satisfies IAdminHomeTodayReader;
  const service = new AdminHomeTodayService({
    reader,
    departmentName: (slug) => (slug === "watches-clocks" ? "Watches & clocks" : null),
    now: () => now,
  });
  return { service, reader };
}

const finance = { role: "staff" as const, staffRoles: ["finance"] as never };
const admin = { role: "staff" as const, staffRoles: ["administrator"] as never };
const clerk = { role: "staff" as const, staffRoles: ["saleroom_clerk"] as never };
const fulfilment = { role: "staff" as const, staffRoles: ["fulfilment"] as never };

describe("today's timeline", () => {
  it("gives the events in the timeline's own shape, earliest first, in a valid response", async () => {
    const { service } = build({
      sales: [
        sale({
          startTime: new Date("2026-12-21T10:00:00Z"),
          endTime: new Date("2026-12-21T18:00:00Z"),
          firstLotClosesAt: new Date("2026-12-21T15:00:00Z"),
          live: true,
          telephoneBookings: 3,
        }),
      ],
      collections: [
        {
          venueId: "v1",
          venueName: "Warehouse",
          slotStart: new Date("2026-12-21T11:00:00Z"),
          bookings: 2,
        },
      ],
      disputes: [{ id: "d1", dueBy: new Date("2026-12-21T16:00:00Z") }],
    });
    const today = homeTodaySchema.parse(await service.getToday(admin));
    expect(today.events.map((e) => [e.at, e.type, e.kind])).toEqual([
      ["2026-12-21T10:00:00.000Z", "sale_opens", "sale"],
      ["2026-12-21T11:00:00.000Z", "collections", "other"],
      ["2026-12-21T15:00:00.000Z", "first_lot_closes", "sale"],
      ["2026-12-21T15:00:00.000Z", "telephone_bidding", "other"],
      ["2026-12-21T16:00:00.000Z", "dispute_due", "legal"],
      ["2026-12-21T18:00:00.000Z", "sale_closes", "sale"],
    ]);
    const opens = today.events[0];
    expect(opens).toMatchObject({
      title: "Vintage Watches opens",
      detail: "Watches & clocks",
      live: true,
      href: "/admin/sales/sale-1",
    });
    expect(today.total).toBe(6);
  });

  it("marks only legal deadlines as legal, and a sale that is not live has no live dot", async () => {
    const { service } = build({
      sales: [sale()],
      disputes: [{ id: "d1", dueBy: new Date("2026-12-21T16:00:00Z") }],
    });
    const { events } = await service.getToday(admin);
    expect(events.filter((e) => e.kind === "legal").map((e) => e.type)).toEqual(["dispute_due"]);
    expect(events.find((e) => e.type === "sale_opens")).not.toHaveProperty("live");
  });

  it("leaves a sale's closing out when it closes on another day, and says nothing for an empty day", async () => {
    const { service } = build({ sales: [sale({ endTime: new Date("2026-12-23T18:00:00Z") })] });
    const { events } = await service.getToday(admin);
    expect(events.map((e) => e.type)).toEqual(["sale_opens"]);
    expect((await build().service.getToday(admin)).events).toEqual([]);
  });

  it("reads each kind of event only for people who may see it", async () => {
    const { service, reader } = build({
      sales: [sale({ telephoneBookings: 1 })],
      collections: [
        { venueId: "v", venueName: "W", slotStart: new Date("2026-12-21T11:00:00Z"), bookings: 1 },
      ],
      disputes: [{ id: "d1", dueBy: new Date("2026-12-21T16:00:00Z") }],
    });
    const types = async (viewer: typeof admin) =>
      (await service.getToday(viewer)).events.map((e) => e.type);
    expect(await types(finance)).toEqual(["sale_opens", "dispute_due"]);
    expect(await types(clerk)).toEqual(["sale_opens", "telephone_bidding"]);
    expect(await types(fulfilment)).toEqual(["sale_opens", "collections"]);
    reader.disputesDue.mockClear();
    await service.getToday(clerk);
    expect(reader.disputesDue).not.toHaveBeenCalled();
  });

  it("refuses nothing to a person with no staff access, and tells them nothing", async () => {
    const { service, reader } = build({ sales: [sale()] });
    const today = await service.getToday({ role: "client", staffRoles: [] as never });
    expect(today.events).toEqual([]);
    expect(reader.sales).not.toHaveBeenCalled();
  });

  it("caps the list at fifty and still says how many there are", async () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      sale({
        saleId: `s${String(i).padStart(2, "0")}`,
        startTime: new Date(Date.UTC(2026, 11, 21, 8, i % 60)),
        endTime: new Date("2026-12-25T00:00:00Z"),
      }),
    );
    const today = await build({ sales: many }).service.getToday(admin);
    expect(today.events).toHaveLength(50);
    expect(today.total).toBe(60);
  });
});

describe("today is a London day", () => {
  it("asks for midnight to midnight in winter (GMT)", async () => {
    const { service, reader } = build({}, new Date("2026-12-21T23:30:00Z"));
    const today = await service.getToday(admin);
    expect(today.date).toBe("2026-12-21");
    const [span] = reader.sales.mock.calls[0] as unknown as [{ start: Date; end: Date }];
    expect(span.start.toISOString()).toBe("2026-12-21T00:00:00.000Z");
    expect(span.end.toISOString()).toBe("2026-12-22T00:00:00.000Z");
  });

  it("asks for midnight to midnight in summer (BST), so 23:30 UTC is already tomorrow", async () => {
    const { service, reader } = build({}, new Date("2031-07-15T23:30:00Z"));
    const today = await service.getToday(admin);
    expect(today.date).toBe("2031-07-16");
    const [span] = reader.sales.mock.calls[0] as unknown as [{ start: Date; end: Date }];
    expect(span.start.toISOString()).toBe("2031-07-15T23:00:00.000Z");
    expect(span.end.toISOString()).toBe("2031-07-16T23:00:00.000Z");
  });

  it("is 23 hours long the day the clocks go forward (Sunday 30 March 2031)", async () => {
    const { service, reader } = build({}, new Date("2031-03-30T12:00:00Z"));
    await service.getToday(admin);
    const [span] = reader.sales.mock.calls[0] as unknown as [{ start: Date; end: Date }];
    expect(span.start.toISOString()).toBe("2031-03-30T00:00:00.000Z");
    expect(span.end.toISOString()).toBe("2031-03-30T23:00:00.000Z");
    expect((span.end.getTime() - span.start.getTime()) / 3_600_000).toBe(23);
  });

  it("is 25 hours long the day the clocks go back (Sunday 26 October 2031)", async () => {
    const { service, reader } = build({}, new Date("2031-10-26T12:00:00Z"));
    await service.getToday(admin);
    const [span] = reader.sales.mock.calls[0] as unknown as [{ start: Date; end: Date }];
    expect(span.start.toISOString()).toBe("2031-10-25T23:00:00.000Z");
    expect(span.end.toISOString()).toBe("2031-10-27T00:00:00.000Z");
    expect((span.end.getTime() - span.start.getTime()) / 3_600_000).toBe(25);
  });

  it("keeps the instants as ISO, whatever the zone, for the page to word in London time", async () => {
    const { service } = build(
      {
        sales: [
          sale({
            startTime: new Date("2031-07-15T09:00:00Z"),
            endTime: new Date("2031-07-16T18:00:00Z"),
          }),
        ],
      },
      new Date("2031-07-15T08:00:00Z"),
    );
    const { events } = await service.getToday(admin);
    expect(events[0]?.at).toBe("2031-07-15T09:00:00.000Z");
  });
});

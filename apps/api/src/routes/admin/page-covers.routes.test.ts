import type { MediaAssetRecord } from "@auction/persistence/interfaces";
import { normalizeStaffRoles } from "@auction/types";
import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";
import type { IDomainEventSink } from "../../services/domain-event-sink.js";
import { PageCoverService } from "../../services/page-cover/page-cover.service.js";
import { InMemoryPageCoverRepository } from "../../testing/in-memory-page-cover.repository.js";
import { createPageCoverRoutes } from "../page-covers.js";
import type { AdminHono } from "./_shared.js";
import { attachAdminPageCoverRoutes } from "./page-covers.routes.js";

const LOT = "0b8f7a31-4c52-4f0e-9d63-1a7c2e5b9d40";
const MISSING_LOT = "c4d2e6f8-3a1b-4c5d-8e7f-9a0b1c2d3e4f";
const UNSOLD_LOT = "5e1a9c27-7d3b-4f6e-a2c8-0b4d6f8a1c3e";
const ATG_LOT = "9a7c3e51-2b4d-4a6f-8c0e-1d3f5a7b9c2e";
const USER = "user-1";

type Session = { role: string; staffRoles: StaffRoles | undefined };
const cataloguer: Session = { role: "staff", staffRoles: normalizeStaffRoles(["cataloguer"]) };
const administrator: Session = {
  role: "staff",
  staffRoles: normalizeStaffRoles(["administrator"]),
};
const readOnly: Session = { role: "staff", staffRoles: normalizeStaffRoles(["read_only"]) };
const salesManager: Session = { role: "staff", staffRoles: normalizeStaffRoles(["sales_manager"]) };
const client: Session = { role: "client", staffRoles: undefined };

const media = new Map<string, MediaAssetRecord>();
const published: { eventType: string; aggregateId: string; payload: unknown; actor: unknown }[] =
  [];

const events: IDomainEventSink = {
  publish: async (event) => {
    published.push({
      eventType: event.eventType,
      aggregateId: event.aggregateId,
      payload: event.payload,
      actor: event.actorUserId,
    });
  },
  withTx() {
    return events;
  },
};

function picture(key: string, width: number, height: number) {
  media.set(key, { key, width, height, blurDataURL: "data:image/webp;base64,AAAA" });
}

function setup() {
  const covers = new InMemoryPageCoverRepository();
  covers.addLot(LOT);
  covers.addLot(UNSOLD_LOT, { hasWinner: false });
  covers.addLot(ATG_LOT, { status: "draft", hasWinner: false });
  const service = new PageCoverService({
    covers,
    events,
    media: {
      lookupByKeys: async (keys) =>
        new Map(
          keys.flatMap((key) => (media.has(key) ? [[key, media.get(key)] as const] : [])),
        ) as never,
    },
  });
  const platform: AdminHono = new Hono();
  platform.use("*", async (c, next) => {
    const session = JSON.parse(c.req.header("x-test-session") ?? "{}") as Session;
    c.set("userId", USER);
    c.set("userRole", session.role);
    c.set("userStaffRoles", session.staffRoles);
    await next();
  });
  attachAdminPageCoverRoutes(platform, service);
  const app = new Hono();
  app.route("/admin", platform);
  app.route("/page-covers", createPageCoverRoutes({ covers: service }));

  const as = (session: Session) => {
    const call = (method: string, path: string, body?: unknown) =>
      app.request(`http://test/admin${path}`, {
        method,
        headers: { "content-type": "application/json", "x-test-session": JSON.stringify(session) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return {
      list: () => call("GET", "/page-covers"),
      set: (page: string, body: unknown) => call("PUT", `/page-covers/${page}`, body),
      clear: (page: string) => call("DELETE", `/page-covers/${page}`),
      creditLot: (lotId: string) => call("GET", `/page-covers/credit-lots/${lotId}`),
    };
  };
  const publicRead = () => app.request("http://test/page-covers");
  return { as, publicRead };
}

const body = {
  imageKey: "uploads/sell.jpg",
  focal: { x: 0.4, y: 0.5 },
  phoneCrop: { x: 0.1, y: 0.1, width: 0.6, height: 0.7 },
  look: "photo",
  creditLotId: LOT,
};

beforeEach(() => {
  media.clear();
  published.length = 0;
  picture("uploads/sell.jpg", 3000, 1500);
});

describe("page cover routes: who may use them", () => {
  it("lets a catalogue editor and an administrator set and clear a picture", async () => {
    const { as } = setup();
    for (const session of [cataloguer, administrator]) {
      expect((await as(session).set("sell", body)).status).toBe(200);
      expect((await as(session).clear("sell")).status).toBe(204);
    }
  });

  it("lets read-only staff open the list but not change it", async () => {
    const { as } = setup();
    expect((await as(readOnly).list()).status).toBe(200);
    expect((await as(readOnly).set("sell", body)).status).toBe(403);
    expect((await as(readOnly).clear("sell")).status).toBe(403);
  });

  it("keeps the screen closed to staff without catalogue rights and to clients", async () => {
    const { as } = setup();
    for (const session of [salesManager, client]) {
      expect((await as(session).list()).status).toBe(403);
      expect((await as(session).set("sell", body)).status).toBe(403);
    }
  });
});

describe("page cover routes: setting a picture", () => {
  it("stores the picture with the size read from storage and returns it", async () => {
    const { as } = setup();
    const res = await as(cataloguer).set("about", body);
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: Record<string, unknown> };
    expect(data).toMatchObject({
      pageKey: "about",
      imageKey: "uploads/sell.jpg",
      width: 3000,
      height: 1500,
      look: "photo",
      creditLotId: LOT,
      updatedBy: USER,
    });
    const list = (await (await as(cataloguer).list()).json()) as { data: { pageKey: string }[] };
    expect(list.data.map((row) => row.pageKey)).toEqual(["about"]);
  });

  it("replaces an earlier picture for the same page", async () => {
    const { as } = setup();
    picture("uploads/other.jpg", 1800, 900);
    await as(cataloguer).set("sell", body);
    await as(cataloguer).set("sell", { ...body, imageKey: "uploads/other.jpg", look: "object" });
    const list = (await (await as(cataloguer).list()).json()) as {
      data: { imageKey: string; look: string }[];
    };
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({ imageKey: "uploads/other.jpg", look: "object" });
  });

  it("refuses a picture that is not in LAX storage", async () => {
    const { as } = setup();
    const res = await as(cataloguer).set("sell", { ...body, imageKey: "uploads/unknown.jpg" });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe("image_processing");
  });

  it("refuses a credit lot that does not exist", async () => {
    const { as } = setup();
    const res = await as(cataloguer).set("sell", { ...body, creditLotId: MISSING_LOT });
    expect(res.status).toBe(404);
    expect(((await res.json()) as { code: string }).code).toBe("lot_not_found");
  });

  it("refuses a credit lot that has not sold, or that runs on ATG", async () => {
    const { as } = setup();
    for (const creditLotId of [UNSOLD_LOT, ATG_LOT]) {
      const res = await as(cataloguer).set("sell", { ...body, creditLotId });
      expect(res.status).toBe(422);
      expect(((await res.json()) as { code: string }).code).toBe("lot_not_sold");
    }
  });

  it("checks the credit lot before the picture, so a wrong lot is named even while a picture processes", async () => {
    const { as } = setup();
    const res = await as(cataloguer).set("sell", {
      ...body,
      imageKey: "uploads/unknown.jpg",
      creditLotId: MISSING_LOT,
    });
    expect(((await res.json()) as { code: string }).code).toBe("lot_not_found");
  });

  it("asks for a description of an object cover that credits no lot", async () => {
    const { as } = setup();
    const object = { imageKey: "uploads/sell.jpg", focal: { x: 0.5, y: 0.5 }, look: "object" };
    expect((await as(cataloguer).set("private_sales", object)).status).toBe(400);
    const res = await as(cataloguer).set("private_sales", { ...object, alt: "A blue bowl" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { alt: string } }).data.alt).toBe("A blue bowl");
  });

  it("refuses a page that has no cover, a focal point outside the picture and a bad look", async () => {
    const { as } = setup();
    expect((await as(cataloguer).set("contact", body)).status).toBe(400);
    expect((await as(cataloguer).set("sell", { ...body, focal: { x: 2, y: 0 } })).status).toBe(400);
    expect((await as(cataloguer).set("sell", { ...body, look: "plain" })).status).toBe(400);
  });

  it("stores a picture without a phone crop or a credit lot", async () => {
    const { as } = setup();
    const res = await as(cataloguer).set("private_sales", {
      imageKey: "uploads/sell.jpg",
      focal: { x: 0.5, y: 0.5 },
      look: "object",
      alt: "A blue bowl",
    });
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: Record<string, unknown> };
    expect(data).toMatchObject({ phoneCrop: null, creditLotId: null, alt: "A blue bowl" });
  });
});

describe("page cover routes: the audit trail", () => {
  it("records who set a picture and who removed it", async () => {
    const { as } = setup();
    await as(cataloguer).set("sell", body);
    await as(cataloguer).clear("sell");
    expect(published).toEqual([
      {
        eventType: "page_cover.set",
        aggregateId: "sell",
        payload: { page: "sell", imageKey: "uploads/sell.jpg", look: "photo", creditLotId: LOT },
        actor: USER,
      },
      {
        eventType: "page_cover.cleared",
        aggregateId: "sell",
        payload: { page: "sell" },
        actor: USER,
      },
    ]);
  });

  it("records nothing when there was no picture to remove", async () => {
    const { as } = setup();
    expect((await as(cataloguer).clear("sell")).status).toBe(204);
    expect(published).toEqual([]);
  });

  it("records nothing when a picture is refused", async () => {
    const { as } = setup();
    await as(cataloguer).set("sell", { ...body, imageKey: "uploads/unknown.jpg" });
    expect(published).toEqual([]);
  });
});

describe("page cover routes: the public read", () => {
  it("is empty until staff choose a picture", async () => {
    const { publicRead } = setup();
    const res = await publicRead();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [] });
  });

  it("returns each chosen picture without who changed it", async () => {
    const { as, publicRead } = setup();
    await as(cataloguer).set("sell", body);
    const { data } = (await (await publicRead()).json()) as { data: Record<string, unknown>[] };
    expect(data).toEqual([
      {
        pageKey: "sell",
        imageKey: "uploads/sell.jpg",
        width: 3000,
        height: 1500,
        focal: { x: 0.4, y: 0.5 },
        phoneCrop: { x: 0.1, y: 0.1, width: 0.6, height: 0.7 },
        look: "photo",
        creditLotId: LOT,
        alt: null,
      },
    ]);
  });

  it("lets the pages' readers cache the list briefly", async () => {
    const { publicRead } = setup();
    const res = await publicRead();
    expect(res.headers.get("cache-control")).toBe("public, max-age=60, stale-while-revalidate=300");
  });
});

describe("page cover routes: checking a credit lot", () => {
  it("names a sold lot for the editor", async () => {
    const { as } = setup();
    const res = await as(cataloguer).creditLot(LOT);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: { id: LOT, title: "Untitled (Blue)", lotNumber: 12, saleName: "Winter sale" },
    });
  });

  it("says why a lot cannot be credited", async () => {
    const { as } = setup();
    const missing = await as(cataloguer).creditLot(MISSING_LOT);
    expect(missing.status).toBe(404);
    const unsold = await as(cataloguer).creditLot(UNSOLD_LOT);
    expect(unsold.status).toBe(422);
    expect(((await unsold.json()) as { code: string }).code).toBe("lot_not_sold");
  });

  it("names the lot for read-only staff too, and keeps it from staff who cannot see the screen", async () => {
    const { as } = setup();
    expect((await as(readOnly).creditLot(LOT)).status).toBe(200);
    for (const session of [salesManager, client]) {
      expect((await as(session).creditLot(LOT)).status).toBe(403);
    }
  });
});

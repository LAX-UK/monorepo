import type { IPageCoverRepository, StoredPageCover } from "@auction/persistence/interfaces";
import type { AdminPageCover, PageCoverKey, PageCoverPick } from "@auction/types";
import type { SetPageCoverBody } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IMediaAssetEnricher } from "../interfaces/media-asset-enricher.js";
import { storedPictureSize } from "../stored-picture-size.js";

export type PageCoverError = {
  status: 404 | 409 | 422;
  message: string;
  code: "image_not_stored" | "image_processing" | "lot_not_found";
};

type Dependencies = {
  covers: IPageCoverRepository;
  /** Pictures' stored sizes; a cover must be a processed picture in LAX storage. */
  media: Pick<IMediaAssetEnricher, "lookupByKeys">;
  events: IDomainEventSink;
};

const PAGE_COVER_AGGREGATE = "page_cover";

function toPick(stored: StoredPageCover): PageCoverPick {
  const { updatedAt: _updatedAt, updatedBy: _updatedBy, ...pick } = stored;
  return pick;
}

function toAdmin(stored: StoredPageCover): AdminPageCover {
  return {
    ...toPick(stored),
    updatedAt: stored.updatedAt.toISOString(),
    updatedBy: stored.updatedBy,
  };
}

/**
 * The cover pictures staff choose for the Bid content pages. A page with no pick has none here:
 * the cover rule in the domain falls back to the department picture, the latest sold lot or a
 * plain title. Staff authority is checked at the route; every change is recorded as an event in
 * the same write.
 */
export class PageCoverService {
  constructor(private readonly deps: Dependencies) {}

  /** Every page that has a pick, as staff see it. */
  async list(): Promise<AdminPageCover[]> {
    return (await this.deps.covers.findAll()).map(toAdmin);
  }

  /** Every page that has a pick, as the public site reads it. */
  async publicCovers(): Promise<PageCoverPick[]> {
    return (await this.deps.covers.findAll()).map(toPick);
  }

  /** Sets a page's pick. The picture must be a processed upload and a credit lot must exist. */
  async set(
    page: PageCoverKey,
    body: SetPageCoverBody,
    actorUserId: string,
  ): Promise<Result<AdminPageCover, PageCoverError>> {
    const size = await storedPictureSize(this.deps.media, body.imageKey);
    if (size.isErr()) return err(size.error);

    if (body.creditLotId && !(await this.deps.covers.lotExists(body.creditLotId))) {
      return err({ status: 404, code: "lot_not_found", message: "That lot was not found." });
    }

    const pick: PageCoverPick = {
      pageKey: page,
      imageKey: body.imageKey,
      width: size.value.width,
      height: size.value.height,
      focal: body.focal,
      phoneCrop: body.phoneCrop,
      look: body.look,
      creditLotId: body.creditLotId,
    };
    const stored = await this.deps.covers.upsert(pick, actorUserId, (tx) =>
      this.deps.events.withTx(tx).publish({
        aggregateType: PAGE_COVER_AGGREGATE,
        aggregateId: page,
        eventType: "page_cover.set",
        payload: {
          page,
          imageKey: pick.imageKey,
          look: pick.look,
          creditLotId: pick.creditLotId,
        },
        actorUserId,
      }),
    );
    return ok(toAdmin(stored));
  }

  /** Removes a page's pick; a page with none is left as it is. */
  async clear(page: PageCoverKey, actorUserId: string): Promise<void> {
    await this.deps.covers.remove(page, (tx) =>
      this.deps.events.withTx(tx).publish({
        aggregateType: PAGE_COVER_AGGREGATE,
        aggregateId: page,
        eventType: "page_cover.cleared",
        payload: { page },
        actorUserId,
      }),
    );
  }
}

import { encodeLotHistoryChangedRedisMessage } from "@auction/validators";
import type { Redis } from "ioredis";
import type { ILotHistoryRefresh } from "../services/sale-paddle.service.js";

/** Tells every page open on the lot, through the channel its bids use, to read the history again. */
export class RedisLotHistoryRefresh implements ILotHistoryRefresh {
  constructor(private readonly redis: Redis) {}

  async historyChanged(lotId: string): Promise<void> {
    await this.redis.publish(`lot:${lotId}:events`, encodeLotHistoryChangedRedisMessage({ lotId }));
  }
}

import "server-only";

import {
  loadHomeLiveCount,
  loadHomeMetrics,
  loadHomeSales,
  loadHomeSummary,
  loadHomeToday,
} from "./home-loaders.server";
import { type HomeLoaders, type HomeModel, type HomeSession, buildHomeModel } from "./home-model";
import type { HomeUrlState } from "./home-url-state";

/** The reads Home makes against the API. */
export const HOME_API_LOADERS: HomeLoaders = {
  metrics: loadHomeMetrics,
  summary: loadHomeSummary,
  today: loadHomeToday,
  sales: loadHomeSales,
  liveCount: loadHomeLiveCount,
};

/** The model for this person and this URL, wired to the API. Nothing is fetched until a block loads. */
export function getHomeModel(session: HomeSession, state: HomeUrlState): HomeModel {
  return buildHomeModel(session, state, HOME_API_LOADERS);
}

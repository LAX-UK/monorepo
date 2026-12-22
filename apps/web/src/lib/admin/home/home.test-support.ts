import type { UserStaffRole } from "@auction/types";
import { HOME_UNAVAILABLE, homeReady } from "./home-load";
import type { HomeLoaders } from "./home-model";
import { DEFAULT_HOME_URL_STATE } from "./home-url-state";

export const STATE = DEFAULT_HOME_URL_STATE;

/** Loaders that answer with empty-but-valid data, and count how often each was called. */
export function fakeLoaders(overrides: Partial<HomeLoaders> = {}) {
  const calls = { metrics: 0, summary: 0, today: 0, sales: 0, liveCount: 0 };
  const loaders: HomeLoaders = {
    metrics: async () => {
      calls.metrics++;
      return homeReady({} as never);
    },
    summary: async () => {
      calls.summary++;
      return homeReady({} as never);
    },
    today: async () => {
      calls.today++;
      return homeReady({} as never);
    },
    sales: async () => {
      calls.sales++;
      return homeReady({ rows: [], total: 0, live: 0, departments: [] });
    },
    liveCount: async () => {
      calls.liveCount++;
      return homeReady(0);
    },
    ...overrides,
  };
  return { loaders, calls };
}

export const failing = () => Promise.resolve(HOME_UNAVAILABLE);

export const session = (...staffRoles: UserStaffRole[]) => ({ staffRoles });

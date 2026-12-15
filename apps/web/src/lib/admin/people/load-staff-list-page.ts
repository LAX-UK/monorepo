import "server-only";

import {
  type StaffListSearchParams,
  buildStaffListPageModel,
} from "@/lib/admin/people/build-staff-list-page-model";
import { getAdminUserList } from "@/lib/data/http/admin-users.reader";
import { EMPTY_ADMIN_USER_LIST_SUMMARY } from "@/lib/data/http/admin-users.shared";
import {
  type StaffAccessSummary,
  getServerStaffAccessSummaries,
} from "@/lib/data/http/staff-access.server";

export async function loadAdminStaffListPage(sp: StaffListSearchParams) {
  const model = buildStaffListPageModel(sp);

  try {
    const page = await getAdminUserList(model.listQueryParams);
    const access = await getServerStaffAccessSummaries(page.rows.map((row) => row.id)).catch(
      (): Record<string, StaffAccessSummary> => ({}),
    );
    return {
      model,
      rows: page.rows,
      access,
      summary: page.summary,
      total: page.total,
      hasNextPage: page.hasNextPage,
      denied: false,
      loadError: null as string | null,
      pagination:
        page.total > 0 && (model.query.offset > 0 || page.hasNextPage)
          ? {
              offset: model.query.offset,
              limit: model.query.limit,
              countOnPage: page.rows.length,
              total: page.total,
              prevHref:
                model.query.offset > 0
                  ? model.buildPaginationHref({
                      offset: Math.max(0, model.query.offset - model.query.limit),
                    })
                  : null,
              nextHref: page.hasNextPage
                ? model.buildPaginationHref({
                    offset: model.query.offset + model.query.limit,
                  })
                : null,
            }
          : null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load staff.";
    const denied = message === "forbidden";
    return {
      model,
      rows: [],
      access: {} as Record<string, StaffAccessSummary>,
      summary: EMPTY_ADMIN_USER_LIST_SUMMARY,
      total: 0,
      hasNextPage: false,
      denied,
      loadError: denied ? null : message,
      pagination: null,
    };
  }
}

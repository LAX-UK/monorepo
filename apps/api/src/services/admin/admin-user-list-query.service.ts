import type {
  AdminUserListFilter,
  AdminUserListRow,
  AdminUserListSummary,
  IAdminUserBrowseReader,
} from "@auction/persistence/interfaces";

/** A list row with whether the account holds a LAX Admin role now. */
export type AdminUserListPageRow = AdminUserListRow & { holdsLaxAdminRole: boolean };

export type AdminUserListPage = {
  rows: AdminUserListPageRow[];
  total: number;
  offset: number;
  limit: number;
  summary: AdminUserListSummary;
};

/** Paginated admin users directory read model (no mutation logic). */
export class AdminUserListQueryService {
  constructor(
    private readonly users: IAdminUserBrowseReader,
    private readonly laxAdminRoles: {
      holdingLaxAdminRole(ids: string[]): Promise<ReadonlySet<string>>;
    },
  ) {}

  async getPage(filter: AdminUserListFilter): Promise<AdminUserListPage> {
    const [listResult, summary] = await Promise.all([
      this.users.list(filter),
      this.users.summarize(filter),
    ]);
    const holders = await this.laxAdminRoles.holdingLaxAdminRole(
      listResult.rows.map((row) => row.id),
    );
    return {
      rows: listResult.rows.map((row) => ({ ...row, holdsLaxAdminRole: holders.has(row.id) })),
      total: summary.total,
      offset: filter.offset,
      limit: filter.limit,
      summary,
    };
  }
}

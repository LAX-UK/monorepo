/** The department on a staff member's record. Read-only for now: nothing here writes it. */
export interface IStaffDepartmentReader {
  /** The department slug, or null when none is set or the person has no profile. */
  getDepartment(userId: string): Promise<string | null>;
}

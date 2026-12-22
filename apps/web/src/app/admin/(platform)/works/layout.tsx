import { createAdminSegmentLayout } from "@/lib/auth/create-admin-segment-layout";
import { ADMIN_WORKS_PATH } from "@/lib/navigation/admin-path";
import { ADMIN_HOME_ACCESS } from "@/lib/navigation/staff-nav-access";

export default createAdminSegmentLayout(ADMIN_WORKS_PATH, ADMIN_HOME_ACCESS);

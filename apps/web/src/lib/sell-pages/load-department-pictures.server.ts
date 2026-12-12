import "server-only";

import { getServerCategoryReader } from "@/lib/data/http/categories.server";
import { type LoadResult, settle } from "@/lib/marketing/load-result";

/** The picture of each department, by its slug; a department with none is left out. */
export async function loadDepartmentPictures(): Promise<LoadResult<Record<string, string | null>>> {
  return settle("department pictures", async () => {
    const categories = await (await getServerCategoryReader()).list();
    return Object.fromEntries(
      categories
        .filter((category) => !category.archived)
        .map((category) => [category.slug, category.heroImageKey]),
    );
  });
}

import { cache } from "react";
import { loadPortfolioItems } from "./load-portfolio-data";

/**
 * The portfolio read for one Portfolio render. The page streams its sections, and sharing one
 * read means the products are asked once however many sections wait on the answer.
 */
export const loadPortfolioPageItems = cache(loadPortfolioItems);

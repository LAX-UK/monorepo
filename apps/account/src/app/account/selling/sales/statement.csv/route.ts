import { loadSellingPage } from "@/server/application/load-selling";
import { loadSalesSection } from "@/server/application/load-selling-sections";
import { ACCOUNT_ROUTES } from "@/server/domain/account-settings.vm";
import {
  SELLING_ROUTES,
  salesStatementUnavailableHref,
} from "@/server/domain/selling/selling-routes";
import { parseSalesPeriod, salesStatementCsv } from "@/server/domain/selling/selling-sales.vm";
import { type NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * The sales statement for the chosen period as a CSV file. The file opens by navigation, so a
 * failure is never answered with a bare text page: someone without the Sales tool goes Home, as
 * the Selling pages send them, and an outage lands on the designed "statement unavailable" page,
 * whose "Try again" asks for the same file.
 */
export async function GET(request: NextRequest) {
  const period = parseSalesPeriod(request.nextUrl.searchParams.get("period") ?? undefined);
  const unavailable = () =>
    NextResponse.redirect(new URL(salesStatementUnavailableHref(period), request.url), 303);
  const context = await loadSellingPage("sales");
  if (context.status === "unsigned") {
    const login = new URL("/api/auth/login", request.url);
    login.searchParams.set("returnTo", SELLING_ROUTES.sales);
    return NextResponse.redirect(login, 303);
  }
  if (context.status === "forbidden") {
    return NextResponse.redirect(new URL(ACCOUNT_ROUTES.overview, request.url), 303);
  }
  if (context.status !== "ok") return unavailable();
  const loaded = await loadSalesSection(context.handle, period);
  if (loaded.status === "unavailable") return unavailable();
  const name = `lax-sales-${period}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(salesStatementCsv(loaded.view.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

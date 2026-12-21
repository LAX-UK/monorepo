import "server-only";

import { type BooksCardModel, toBooksCardModel } from "@/lib/admin/finance/books-connection.vm";
import { getBooksConnectionStatus } from "@/lib/data/http/admin-books-connection.server";

/** The card's data. A failure becomes a model, so the queue under it never breaks. */
export async function loadBooksCardModel(canAct: boolean): Promise<BooksCardModel> {
  try {
    const status = await getBooksConnectionStatus();
    return toBooksCardModel({ status, forbidden: false, canAct });
  } catch (error) {
    const forbidden = error instanceof Error && error.message === "forbidden";
    return toBooksCardModel({ status: null, forbidden, canAct });
  }
}

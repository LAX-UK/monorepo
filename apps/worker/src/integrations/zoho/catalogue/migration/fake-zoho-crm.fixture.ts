import type {
  CrmCoqlPage,
  CrmCoqlQuery,
  CrmFieldValue,
  CrmGateway,
  CrmRecordResult,
  CrmUpdateByIdInput,
  CrmUpsertInput,
} from "../../../crm/crm-gateway.js";

type Row = Record<string, unknown>;
type Module =
  | "Print_Products"
  | "Edition_Ledgers"
  | "Print_SKUs"
  | "Products"
  | "Dispatch_Fulfilments"
  | "Framing_Jobs";

/**
 * Zoho CRM faked at the client boundary, for tests only: the COQL reads and the keyed writes the
 * catalogue migration and the print group mirror make, against records held in memory. Lookups are
 * kept as `{ id }` and returned that way, as Zoho does; a write can be made to fail once, by
 * record or key, to test what an apply does with a refused write.
 */
export class FakeZohoCrm implements CrmCoqlQuery, Pick<CrmGateway, "upsert" | "updateById"> {
  readonly records: Record<Module, Row[]> = {
    Print_Products: [],
    Edition_Ledgers: [],
    Print_SKUs: [],
    Products: [],
    Dispatch_Fulfilments: [],
    Framing_Jobs: [],
  };
  readonly writes: { module: string; action: "insert" | "update"; id: string; fields: Row }[] = [];
  /** New ids are unique per fake, so records made in a shared test database never collide. */
  private nextId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  private readonly failNext = new Set<string>();

  /** Adds a record as Zoho holds it; returns its id. */
  seed(module: Module, fields: Row): string {
    const id = typeof fields.id === "string" ? fields.id : String(this.nextId++);
    this.records[module].push({ ...fields, id });
    return id;
  }

  find(module: Module, id: string): Row | undefined {
    return this.records[module].find((row) => row.id === id);
  }

  findBy(module: Module, field: string, value: string): Row | undefined {
    return this.records[module].find((row) => row[field] === value);
  }

  /** The next write to this record id or unique key value is refused (Zoho's INVALID_DATA). */
  refuseNextWrite(idOrKey: string): void {
    this.failNext.add(idOrKey);
  }

  async queryCoql(query: string): Promise<CrmCoqlPage> {
    const match =
      /^select (.+) from (\w+) where (.+?)(?: order by id asc)? limit (?:0, )?(\d+)$/.exec(query);
    if (!match) throw new Error(`fake Zoho cannot read: ${query}`);
    const [, fieldList, module, where, limit] = match as unknown as [
      string,
      string,
      Module,
      string,
      string,
    ];
    const fields = fieldList.split(", ");
    const rows = [...(this.records[module] ?? [])].sort((a, b) => compareIds(a.id, b.id));
    const matching = rows.filter((row) => matches(row, where));
    const page = matching.slice(0, Number(limit));
    return {
      rows: page.map((row) => Object.fromEntries(fields.map((f) => [f, row[f] ?? null]))),
      moreRecords: matching.length > page.length,
    };
  }

  async upsert(input: CrmUpsertInput): Promise<CrmRecordResult> {
    const module = input.module as Module;
    const key = input.duplicateCheckFields[0] as string;
    const value = input.fields[key];
    if (typeof value === "string" && this.failNext.delete(value)) return refusedResult(module);
    const existing = this.records[module].find((row) => row[key] === value);
    if (existing) {
      Object.assign(existing, input.fields);
      this.writes.push({
        module,
        action: "update",
        id: existing.id as string,
        fields: input.fields,
      });
      return {
        module: input.module,
        recordId: existing.id as string,
        action: "upsert",
        status: "success",
      };
    }
    const id = this.seed(module, input.fields as Row);
    this.writes.push({ module, action: "insert", id, fields: input.fields });
    return { module: input.module, recordId: id, action: "upsert", status: "success" };
  }

  async updateById(input: CrmUpdateByIdInput): Promise<CrmRecordResult> {
    const module = input.module as Module;
    if (this.failNext.delete(input.recordId)) return refusedResult(module);
    const existing = this.find(module, input.recordId);
    if (!existing) {
      return {
        module: input.module,
        recordId: input.recordId,
        action: "update",
        status: "error",
        code: "INVALID_DATA",
        message: "the id given seems to be invalid",
      };
    }
    Object.assign(existing, input.fields as Record<string, CrmFieldValue>);
    this.writes.push({ module, action: "update", id: input.recordId, fields: input.fields });
    return { module: input.module, recordId: input.recordId, action: "update", status: "success" };
  }
}

function refusedResult(module: Module): CrmRecordResult {
  return {
    module,
    recordId: "",
    action: "upsert",
    status: "error",
    code: "INVALID_DATA",
    message: "refused by the test",
  };
}

const idOf = (value: unknown) => String(value ?? "");

/** Zoho ids are digit strings, ordered as numbers. */
function compareIds(a: unknown, b: unknown): number {
  const left = idOf(a);
  const right = idOf(b);
  return left.length - right.length || (left < right ? -1 : left > right ? 1 : 0);
}

function fieldText(row: Row, field: string): string | null {
  const value = row[field];
  if (value === null || value === undefined) return null;
  if (typeof value === "object" && "id" in (value as object))
    return idOf((value as { id: unknown }).id);
  return String(value);
}

/** The `where` clauses the catalogue reads use: `is not null`, `=` and `id >`, joined by `and`. */
function matches(row: Row, where: string): boolean {
  return where.split(" and ").every((clause) => {
    const notNull = /^(\w+) is not null$/.exec(clause);
    if (notNull) return fieldText(row, notNull[1] as string) !== null;
    const compare = /^(\w+) (=|>) '(.*)'$/.exec(clause);
    if (!compare) throw new Error(`fake Zoho cannot filter: ${clause}`);
    const [, field, op, raw] = compare as unknown as [string, string, string, string];
    const value = raw.replaceAll("\\'", "'");
    const actual = fieldText(row, field);
    if (actual === null) return false;
    return op === "=" ? actual === value : compareIds(actual, value) > 0;
  });
}

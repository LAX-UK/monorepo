/** The bank refund server actions for the harness: nothing reaches an API; every call is refused. */
const refused = async () => ({ ok: false as const, error: "Not available here" });
export const lookUpBankRefundResultAction = refused;
export const requestBankRefundResultAction = refused;
export const approveBankRefundResultAction = refused;
export const recordBankRefundResultAction = refused;
export const withdrawBankRefundResultAction = refused;
export const recordBankSourceResultAction = refused;
export const correctBankSourceResultAction = refused;

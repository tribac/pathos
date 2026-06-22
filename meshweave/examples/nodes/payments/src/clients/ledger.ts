// AUTO-GENERATED client for node "ledger" (meshweave convention: src/clients/<node>.ts).
// Method names mirror the ledger contract's operationIds, so meshweave can map each
// call site straight to an operation. `reverseEntry` is intentionally NOT in ledger's
// contract — it demonstrates drift detection.
export class LedgerClient {
  constructor(private readonly baseUrl: string) {}

  async postEntry(body: { amount: number; account: string }): Promise<{ id: string }> {
    return { id: "e_1" };
  }

  async getBalance(accountId: string): Promise<{ balance: number }> {
    return { balance: 0 };
  }

  async reverseEntry(entryId: string): Promise<void> {
    // calls an operation the ledger node does not actually expose
  }
}

// Minimal stand-in implementation for the ledger node. In a real node these
// handlers would be generated from openapi.yaml and filled in with logic.
export async function postEntry(body: { amount: number; account: string }) {
  return { id: "e_1", ...body };
}

export async function getBalance(accountId: string) {
  return { account: accountId, balance: 0 };
}

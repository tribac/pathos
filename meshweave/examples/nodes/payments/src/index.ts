import { LedgerClient } from "./clients/ledger";

const ledger = new LedgerClient(process.env.LEDGER_URL ?? "http://ledger");

// payments consumes the ledger node. meshweave derives these edges from the calls
// below — no manual dependency declaration required.
export async function createPayment(amount: number, account: string) {
  await ledger.postEntry({ amount, account }); // edge -> ledger.postEntry (high confidence)
  return { id: "p_1", amount, account };
}

export async function refundPayment(entryId: string) {
  await ledger.reverseEntry(entryId); // edge -> ledger.reverseEntry (drift: not in contract)
}

export async function getPayment(id: string) {
  return { id, amount: 0 };
}

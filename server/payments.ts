import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { parseAbiItem, TransactionNotFoundError, TransactionReceiptNotFoundError, type Address, type Hex } from "viem";
import { db } from "@/db";
import { auditLogs, hackathonEvidence, orderPayments, orders } from "@/db/schema";
import { celoPublicClient, getAttributionCode } from "@/lib/chain/celo";
import { CNGN, isPayoutAddress, judgeConversion, judgePayment, nairaUnits, type ChainReceipt, type ChainTx } from "@/lib/pay/naira";
import { reportSwap, requestQuote, type QuoteResult, type TakerProof } from "@/lib/pay/textile";
import { HttpError } from "@/server/authz";
import { getStore } from "@/server/storefront";

export type Payment = typeof orderPayments.$inferSelect;
type Order = typeof orders.$inferSelect;
type Store = NonNullable<Awaited<ReturnType<typeof getStore>>>;

/** The public attribution tag, or null when it isn't configured (payments are then switched off). */
export function paymentTag(): string | null {
  try { return getAttributionCode(); } catch { return null; }
}

/** Online payment is offered only for a naira store that has said where its money should go. */
export function paymentsReady(store: { currency: string; payoutAddress: string | null }): boolean {
  return store.currency === "NGN" && !!store.payoutAddress && isPayoutAddress(store.payoutAddress) && !!paymentTag();
}

export const ORDER_CODE_RE = /^[A-Z2-9]{8}$/;

/** The order behind a public store address and order code. Knowing both is what grants access. */
export async function loadOrder(slug: string, code: string) {
  const store = await getStore(slug);
  if (!store || !ORDER_CODE_RE.test(code)) throw new HttpError(404, "Order not found");
  const [order] = await db.select().from(orders).where(and(eq(orders.code, code), eq(orders.businessId, store.id))).limit(1);
  if (!order) throw new HttpError(404, "Order not found");
  return { store, order };
}

export async function getPayment(orderId: string): Promise<Payment | null> {
  const [p] = await db.select().from(orderPayments).where(eq(orderPayments.orderId, orderId)).limit(1);
  return p ?? null;
}

const chainDown = () => new HttpError(503, "We couldn't read the Celo network just now. Your money is not affected; please try again.");

/** Creates the payment record for an order (once), or brings its receiving address up to date. */
export async function startPayment(store: Store, order: Order): Promise<Payment> {
  const existing = await getPayment(order.id);
  if (existing?.status === "paid") return existing;
  if (order.status === "cancelled") throw new HttpError(409, "This order was cancelled, so it can't be paid.");
  if (!paymentsReady(store)) throw new HttpError(409, "This store isn't taking online payments yet.");
  const payout = store.payoutAddress as string;

  if (!existing) {
    const head = await celoPublicClient().getBlockNumber().catch(() => { throw chainDown(); });
    await db.insert(orderPayments).values({
      orderId: order.id, businessId: store.id, reference: randomBytes(16).toString("hex"),
      amountUnits: nairaUnits(order.totalMinor).toString(), payoutAddresses: [payout], scannedBlock: Number(head) - 1,
    }).onConflictDoNothing({ target: orderPayments.orderId });
    return (await getPayment(order.id))!;
  }
  if (existing.payoutAddresses.at(-1) !== payout) {
    const [updated] = await db.update(orderPayments)
      .set({ payoutAddresses: [...existing.payoutAddresses.filter((a) => a !== payout), payout] })
      .where(eq(orderPayments.id, existing.id)).returning();
    return updated;
  }
  return existing;
}

async function readTx(hash: Hex): Promise<{ tx: ChainTx; receipt: ChainReceipt } | null> {
  const client = celoPublicClient();
  try {
    const [tx, receipt] = await Promise.all([client.getTransaction({ hash }), client.getTransactionReceipt({ hash })]);
    return { tx, receipt };
  } catch (e) {
    if (e instanceof TransactionNotFoundError || e instanceof TransactionReceiptNotFoundError) return null; // not mined yet
    console.error("celo read failed", e instanceof Error ? e.message.split("\n")[0] : e);
    throw chainDown();
  }
}

const isDuplicate = (e: unknown) => /duplicate key|_uq/i.test(`${e instanceof Error ? e.message : ""} ${(e as { cause?: Error })?.cause?.message ?? ""}`);

export type Outcome = { status: "paid" | "converted" | "pending" } | { status: "rejected"; reason: string };

/** Marks an order paid only if Celo itself shows the matching transfer. Safe to call repeatedly. */
export async function confirmPayment(payment: Payment, txHash: Hex): Promise<Outcome> {
  const hash = txHash.toLowerCase() as Hex;
  if (payment.status === "paid") return payment.txHash === hash ? { status: "paid" } : { status: "rejected", reason: "This order is already paid." };
  const code = paymentTag();
  if (!code) throw new HttpError(503, "Online payments are switched off.");
  const found = await readTx(hash);
  if (!found) return { status: "pending" };
  const verdict = judgePayment(found.tx, found.receipt, {
    units: BigInt(payment.amountUnits), payouts: payment.payoutAddresses, reference: payment.reference, code,
  });
  if (!verdict.ok) return { status: "rejected", reason: verdict.reason };

  try {
    const [row] = await db.update(orderPayments)
      .set({ status: "paid", txHash: hash, payerAddress: verdict.payer, paidAt: new Date(), tagged: verdict.tagged })
      .where(and(eq(orderPayments.id, payment.id), eq(orderPayments.status, "awaiting")))
      .returning({ id: orderPayments.id });
    if (!row) return { status: "paid" }; // another request recorded it first
  } catch (e) {
    if (isDuplicate(e)) return { status: "rejected", reason: "That transaction has already been used for another order." };
    throw e;
  }
  await db.insert(auditLogs).values({ businessId: payment.businessId, actorType: "system", action: "payment.confirmed", targetType: "order", targetId: payment.orderId, metadata: { txHash: hash, amountUnits: payment.amountUnits, tagged: verdict.tagged } });
  // Evidence for the hackathon. Whether the payer is independent can't be known here, so it is never auto-counted.
  await db.insert(hackathonEvidence).values({ track: "textile_fx", businessId: payment.businessId, task: "Order paid to seller in cNGN", integration: "cNGN transfer", chainId: 42220, walletAddress: verdict.payer, txHash: hash, outcome: "confirmed", evidenceUrl: `https://celoscan.io/tx/${hash}`, attributionTagged: verdict.tagged, eligibleToCount: false });
  return { status: "paid" };
}

const TRANSFER = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
const CHUNK = 5000n; // the public RPC's largest log range
const MAX_CHUNKS = 4;

/**
 * Finds a payment even if the shopper closed the page before reporting it: looks through cNGN
 * transfers into the seller's address since the payment was started. Never throws.
 */
export async function findPayment(payment: Payment): Promise<Payment> {
  if (payment.status !== "awaiting") return payment;
  if (payment.checkedAt && Date.now() - payment.checkedAt.getTime() < 15_000) return payment;
  try {
    const client = celoPublicClient();
    const head = await client.getBlockNumber();
    let from = BigInt(payment.scannedBlock) + 1n;
    let scanned = BigInt(payment.scannedBlock);
    for (let i = 0; i < MAX_CHUNKS && from <= head; i++) {
      const to = from + CHUNK - 1n < head ? from + CHUNK - 1n : head;
      const logs = await client.getLogs({ address: CNGN, event: TRANSFER, args: { to: payment.payoutAddresses as Address[] }, fromBlock: from, toBlock: to });
      for (const log of logs) {
        if (log.args.value?.toString() !== payment.amountUnits) continue;
        if ((await confirmPayment(payment, log.transactionHash)).status === "paid") return (await getPayment(payment.orderId))!;
      }
      scanned = to;
      from = to + 1n;
    }
    // Re-read the last few blocks next time, in case the node was slightly behind.
    const mark = scanned >= head ? head - 20n : scanned;
    await db.update(orderPayments)
      .set({ scannedBlock: Math.max(payment.scannedBlock, Number(mark)), checkedAt: new Date() })
      .where(eq(orderPayments.id, payment.id));
  } catch (e) {
    console.error("payment search failed", e instanceof Error ? e.message.split("\n")[0] : e);
  }
  return (await getPayment(payment.orderId)) ?? payment;
}

export async function quoteConversion(payment: Payment, taker: Address, proof?: TakerProof): Promise<QuoteResult> {
  if (payment.status === "paid") throw new HttpError(409, "This order is already paid.");
  const result = await requestQuote({ units: BigInt(payment.amountUnits), taker, proof });
  if (result.kind === "quoted") {
    await db.update(orderPayments).set({ quoteRfqId: result.quote.rfqId, quoteTaker: taker }).where(eq(orderPayments.id, payment.id));
  }
  return result;
}

/** Records the shopper's Textile FX conversion (USD₮ → cNGN) once Celo shows it. */
export async function confirmConversion(payment: Payment, txHash: Hex): Promise<Outcome> {
  const hash = txHash.toLowerCase() as Hex;
  if (payment.conversionTxHash) return payment.conversionTxHash === hash ? { status: "converted" } : { status: "rejected", reason: "A conversion is already recorded for this order." };
  const code = paymentTag();
  if (!code || !payment.quoteTaker) return { status: "rejected", reason: "No dollar price was requested for this order." };
  const found = await readTx(hash);
  if (!found) return { status: "pending" };
  const verdict = judgeConversion(found.tx, found.receipt, { taker: payment.quoteTaker, units: BigInt(payment.amountUnits), code });
  if (!verdict.ok) return { status: "rejected", reason: verdict.reason };
  try {
    const [row] = await db.update(orderPayments)
      .set({ conversionTxHash: hash, conversionTagged: verdict.tagged })
      .where(and(eq(orderPayments.id, payment.id), isNull(orderPayments.conversionTxHash)))
      .returning({ id: orderPayments.id });
    if (!row) return { status: "converted" };
  } catch (e) {
    if (isDuplicate(e)) return { status: "rejected", reason: "That conversion has already been used for another order." };
    throw e;
  }
  await db.insert(hackathonEvidence).values({ track: "textile_fx", businessId: payment.businessId, task: "USD₮ converted to cNGN at checkout", integration: "Textile FX RFQ v2", chainId: 42220, walletAddress: payment.quoteTaker, txHash: hash, providerConfirmation: payment.quoteRfqId, outcome: "confirmed", evidenceUrl: `https://celoscan.io/tx/${hash}`, attributionTagged: verdict.tagged, eligibleToCount: false });
  if (payment.quoteRfqId) await reportSwap(payment.quoteRfqId, hash);
  return { status: "converted" };
}

/** What the shopper's browser is allowed to know. */
export function publicPayment(p: Payment) {
  return {
    status: p.status as "awaiting" | "paid",
    amountUnits: p.amountUnits,
    payout: p.payoutAddresses.at(-1) as string,
    reference: p.reference,
    txHash: p.txHash,
    converted: !!p.conversionTxHash,
    tag: paymentTag(),
  };
}

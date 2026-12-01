import { fromDataSuffix } from "@celo/attribution-tags";
import { concatHex, encodeFunctionData, erc20Abi, isAddress, parseEventLogs, type Address, type Hex, type Log } from "viem";

/**
 * Pure rules for paying a store order in digital naira on Celo mainnet. No network or database
 * here: the browser uses it to build transactions and the server uses it to judge them.
 *
 * Addresses are from the official hackathon page and Textile FX's address book (read 1 Dec 2026).
 */
export const CNGN: Address = "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f"; // Compliant Naira, 6 decimals
export const USDT: Address = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e"; // USD₮, 6 decimals
export const TOKEN_DECIMALS = 6;

/**
 * The only contracts Textile settles through on Celo: the reactor, or the vault executor when a
 * quote fills from an Operator Vault. A quote naming anything else is refused.
 */
export const TEXTILE_SPENDERS: readonly Address[] = [
  "0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3",
  "0x01b006d5c687bde182aa36F542f1f014144742e2",
];

const same = (a: string | null | undefined, b: string) => !!a && a.toLowerCase() === b.toLowerCase();

/** ₦1 = 1 cNGN. Kobo (2 decimals) → cNGN units (6 decimals), whole numbers only. */
export function nairaUnits(totalMinor: number): bigint {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) throw new Error("Order total must be a positive whole number of kobo");
  return BigInt(totalMinor) * 10_000n;
}

/** A seller's receiving address: a real, checksum-valid address that isn't one of the token or settlement contracts. */
export function isPayoutAddress(a: string): a is Address {
  if (!isAddress(a, { strict: true })) return false;
  if (/^0x0{40}$/i.test(a)) return false;
  return ![CNGN, USDT, ...TEXTILE_SPENDERS].some((c) => same(c, a));
}

export const REFERENCE_RE = /^[0-9a-f]{32}$/;

/**
 * `transfer(seller, amount)` followed by the order's reference. The token ignores the extra bytes;
 * we use them to prove a transaction was made for this order. The attribution tag is appended
 * after this by the wallet client.
 */
export function paymentData(payout: Address, units: bigint, reference: string): Hex {
  if (!REFERENCE_RE.test(reference)) throw new Error("Bad payment reference");
  const transfer = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [payout, units] });
  return concatHex([transfer, `0x${reference}`]);
}

export function hasTag(input: Hex, code: string): boolean {
  try {
    return fromDataSuffix(input)?.codes.includes(code) ?? false;
  } catch {
    return false;
  }
}

export interface ChainTx { from: string; to: string | null; input: Hex }
export interface ChainReceipt { status: "success" | "reverted"; logs: Log[] }

const transfers = (receipt: ChainReceipt) => parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs });

export type PaymentVerdict = { ok: true; payer: Address; tagged: boolean } | { ok: false; reason: string };

/**
 * Did this mined transaction pay this order? It must have succeeded, carry the order's reference,
 * and move exactly the order amount of cNGN from someone else into an address offered for it.
 */
export function judgePayment(
  tx: ChainTx,
  receipt: ChainReceipt,
  expected: { units: bigint; payouts: readonly string[]; reference: string; code: string },
): PaymentVerdict {
  if (receipt.status !== "success") return { ok: false, reason: "That transaction failed on Celo, so no money moved." };
  if (!REFERENCE_RE.test(expected.reference) || !tx.input.toLowerCase().includes(expected.reference)) {
    return { ok: false, reason: "That transaction wasn't made for this order." };
  }
  const paying = transfers(receipt).filter(
    (l) => same(l.address, CNGN) && expected.payouts.some((p) => same(l.args.to, p)) && !same(l.args.from, l.args.to),
  );
  const match = paying.find((l) => l.args.value === expected.units);
  if (!match) {
    return { ok: false, reason: paying.length ? "The amount sent doesn't match the order total." : "No digital naira reached the seller in that transaction." };
  }
  return { ok: true, payer: match.args.from, tagged: hasTag(tx.input, expected.code) };
}

export type ConversionVerdict = { ok: true; received: bigint; spent: bigint; tagged: boolean } | { ok: false; reason: string };

/** Did this transaction convert the shopper's USD₮ into at least the order amount of cNGN through Textile? */
export function judgeConversion(
  tx: ChainTx,
  receipt: ChainReceipt,
  expected: { taker: string; units: bigint; code: string },
): ConversionVerdict {
  if (receipt.status !== "success") return { ok: false, reason: "The conversion failed on Celo, so your dollars weren't taken." };
  if (!TEXTILE_SPENDERS.some((s) => same(tx.to, s))) return { ok: false, reason: "That transaction isn't a Textile FX conversion." };
  if (!same(tx.from, expected.taker)) return { ok: false, reason: "That conversion was made by a different wallet." };
  const logs = transfers(receipt);
  const sum = (token: string, who: "from" | "to") =>
    logs.filter((l) => same(l.address, token) && same(l.args[who], expected.taker)).reduce((n, l) => n + l.args.value, 0n);
  const received = sum(CNGN, "to");
  const spent = sum(USDT, "from");
  if (received < expected.units || spent === 0n) return { ok: false, reason: "That transaction didn't convert enough dollars into naira for this order." };
  return { ok: true, received, spent, tagged: hasTag(tx.input, expected.code) };
}

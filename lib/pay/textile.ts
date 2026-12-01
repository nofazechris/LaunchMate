import { isHex, type Address, type Hex } from "viem";
import { z } from "zod";
import { CNGN, TEXTILE_SPENDERS, USDT } from "@/lib/pay/naira";

/**
 * Textile FX RFQ v2, keyless (https://fx-docs.textilecredit.com/api/v2/, read 1 Dec 2026).
 * We only ever ask for one thing: enough cNGN for one order, paid in USD₮, on Celo mainnet.
 */
export const TEXTILE_API = "https://api.textilecredit.com/v2";

export interface TakerProof { nonce: Hex; issuedAt: number; signature: Hex }

/** The message the shopper's wallet signs once to prove it controls the paying address. Moves no money. */
export function proofOfFunds(wallet: Address, nonce: Hex, issuedAt: number) {
  return {
    domain: { name: "Textile Proof of Funds", version: "2", chainId: 42220 },
    types: {
      ProofOfFunds: [
        { name: "purpose", type: "string" },
        { name: "wallet", type: "address" },
        { name: "chainId", type: "uint256" },
        { name: "nonce", type: "bytes32" },
        { name: "issuedAt", type: "uint256" },
      ],
    },
    primaryType: "ProofOfFunds",
    message: {
      purpose: "Proves you control this wallet and its funds. Moves no funds and approves no transfer, trade or allowance.",
      wallet,
      chainId: 42220n,
      nonce,
      issuedAt: BigInt(issuedAt),
    },
  } as const;
}

const digits = z.string().regex(/^\d+$/);
const call = z.object({ to: z.string(), data: z.string(), value: z.string() });
const quoted = z.object({
  rfqId: z.string(),
  status: z.literal("quoted"),
  quote: z.object({ buyAmount: digits, takerPays: digits, expiresAt: z.string(), reactor: z.string(), taker: z.string() }),
  transactions: z.object({ swap: call }),
});

export interface ConversionQuote {
  rfqId: string;
  payUnits: string; // USD₮ units that leave the shopper's wallet, fee included
  receiveUnits: string; // cNGN units the shopper receives
  spender: Address;
  swapData: Hex;
  expiresAt: string;
}

export type QuoteResult =
  | { kind: "quoted"; quote: ConversionQuote }
  | { kind: "needs_proof" }
  | { kind: "unavailable"; message: string };

const no = (message: string): QuoteResult => ({ kind: "unavailable", message });

/** Turns Textile's reply into something safe to hand a wallet, or a plain reason why not. Pure. */
export function readQuote(status: number, body: unknown, want: { units: bigint; taker: Address }): QuoteResult {
  const b = body as { error?: { message?: string; details?: { reason?: string } }; data?: { status?: string; reason?: string } } | null;
  if (status === 401 && b?.error?.details?.reason === "proof_of_control_required") return { kind: "needs_proof" };
  if (status === 429) return no("The exchange is busy. Please try again in a minute.");
  if (status >= 400) {
    const m = b?.error?.message ?? "";
    if (/below the RFQ minimum/i.test(m)) return no("This order is too small to pay in dollars (the minimum is about $1). Please pay in digital naira.");
    if (/balance|hold enough|funds/i.test(m)) return no("This wallet doesn't hold enough USD₮ on Celo for this order.");
    return no("We couldn't get a dollar price right now. Please try again, or pay in digital naira.");
  }
  if (b?.data?.status === "no_quote") return no("No one is offering to convert that amount right now. Please try again shortly, or pay in digital naira.");

  const p = quoted.safeParse(b?.data);
  if (!p.success) return no("The exchange sent an answer we couldn't read. Nothing was taken.");
  const { rfqId, quote, transactions } = p.data;
  const spender = TEXTILE_SPENDERS.find((s) => s.toLowerCase() === quote.reactor.toLowerCase());
  const safe =
    spender &&
    transactions.swap.to.toLowerCase() === spender.toLowerCase() &&
    BigInt(transactions.swap.value) === 0n &&
    isHex(transactions.swap.data) &&
    quote.taker.toLowerCase() === want.taker.toLowerCase() &&
    BigInt(quote.buyAmount) >= want.units &&
    BigInt(quote.takerPays) > 0n;
  if (!safe) return no("The exchange's offer didn't pass our safety checks, so we didn't use it. Nothing was taken.");
  return {
    kind: "quoted",
    quote: { rfqId, payUnits: quote.takerPays, receiveUnits: quote.buyAmount, spender, swapData: transactions.swap.data as Hex, expiresAt: quote.expiresAt },
  };
}

/** Ask for a firm "exact output" quote: exactly `units` cNGN, paid from the taker's USD₮. */
export async function requestQuote(want: { units: bigint; taker: Address; proof?: TakerProof }, fetchImpl: typeof fetch = fetch): Promise<QuoteResult> {
  try {
    const res = await fetchImpl(`${TEXTILE_API}/rfq/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chainId: 42220, sellToken: USDT, buyToken: CNGN, buyAmount: want.units.toString(), taker: want.taker,
        ...(want.proof ? { takerProof: want.proof } : {}),
      }),
      signal: AbortSignal.timeout(75_000),
    });
    return readQuote(res.status, await res.json().catch(() => null), want);
  } catch {
    return no("We couldn't reach the exchange. Please try again, or pay in digital naira.");
  }
}

/** Courtesy report so Textile can match the fill; failure here changes nothing. */
export async function reportSwap(rfqId: string, txHash: string): Promise<void> {
  if (!/^rfq_[A-Za-z0-9_-]+$/.test(rfqId)) return;
  await fetch(`${TEXTILE_API}/rfq/${rfqId}/submit`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ txHash }), signal: AbortSignal.timeout(8000),
  }).catch(() => undefined);
}

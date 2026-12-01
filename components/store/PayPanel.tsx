"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPublicClient, custom, encodeFunctionData, erc20Abi, formatUnits, toHex, type Address, type EIP1193Provider, type Hex } from "viem";
import { celo } from "viem/chains";
import { celoWalletClient } from "@/lib/chain/celo";
import { css } from "@/lib/css";
import { CNGN, TOKEN_DECIMALS, USDT, paymentData } from "@/lib/pay/naira";
import { proofOfFunds, type ConversionQuote, type QuoteResult } from "@/lib/pay/textile";

interface Intent { status: "awaiting" | "paid"; amountUnits: string; payout: Address; reference: string; txHash: Hex | null; converted: boolean; tag: string }
type Outcome = { status: "paid" | "converted" | "pending" } | { status: "rejected"; reason: string };

const CELO_HEX = "0xa4ec"; // 42220
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const wallet = () => (typeof window === "undefined" ? undefined : (window as unknown as { ethereum?: EIP1193Provider }).ethereum);
const naira = (units: string | bigint) => "₦" + Number(formatUnits(BigInt(units), TOKEN_DECIMALS)).toLocaleString("en-NG", { maximumFractionDigits: 2 });
const dollars = (units: string | bigint) => Number(formatUnits(BigInt(units), TOKEN_DECIMALS)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });

/** Plain words for the things wallets commonly refuse. */
function explain(e: unknown): string {
  const text = e instanceof Error ? `${e.message} ${(e as { details?: string }).details ?? ""}` : String((e as { message?: string })?.message ?? e);
  if (/4001|user rejected|user denied|rejected the request/i.test(text)) return "You cancelled in your wallet. That step wasn't sent.";
  if (/insufficient funds|gas required exceeds|exceeds the balance/i.test(text)) return "Your wallet needs a little CELO to pay the network fee. Add some, then try again.";
  if (e instanceof Error && e.name === "PayError") return e.message;
  return "Something went wrong with your wallet. Check it, then try again.";
}
const fail = (message: string) => Object.assign(new Error(message), { name: "PayError" });

const primary = "background:var(--st-accent,#26734D);color:#FFFFFF;border:none;font-size:15px;font-weight:500;padding:13px 18px;border-radius:11px;cursor:pointer";
const secondary = "background:#FFFFFF;color:#202723;border:1px solid #D5DBD6;font-size:15px;font-weight:500;padding:13px 18px;border-radius:11px;cursor:pointer";

export default function PayPanel({ slug, code, storeName, totalLabel }: { slug: string; code: string; storeName: string; totalLabel: string }) {
  const router = useRouter();
  const base = `/api/s/${slug}/orders/${code}/payment`;
  const key = `lm-pay:${code}`;
  const [hasWallet, setHasWallet] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offer, setOffer] = useState<{ quote: ConversionQuote; intent: Intent; account: Address } | null>(null);
  const [copied, setCopied] = useState(false);
  /** A payment that was sent but not yet confirmed. While it exists, no second payment is offered. */
  const [unconfirmed, setUnconfirmed] = useState<Hex | null>(null);
  const resumed = useRef(false);

  const api = useCallback(async <T,>(path: string, body?: unknown): Promise<T> => {
    const res = await fetch(base + path, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw fail(data.error ?? "We couldn't reach the store. Please try again.");
    return data as T;
  }, [base]);

  /** Keeps asking the server until Celo has the transaction. The server decides; we only report. */
  const settle = useCallback(async (path: "/confirm" | "/conversion", txHash: Hex): Promise<Outcome> => {
    for (let i = 0; i < 40; i++) {
      const out = await api<Outcome>(path, { txHash }).catch((): Outcome => ({ status: "pending" }));
      if (out.status !== "pending") return out;
      await wait(3000);
    }
    return { status: "pending" };
  }, [api]);

  const finishPayment = useCallback(async (hash: Hex) => {
    setUnconfirmed(hash);
    setNote("Payment sent. Checking it on Celo…");
    const out = await settle("/confirm", hash);
    if (out.status !== "pending") setUnconfirmed(null);
    if (out.status === "paid") {
      localStorage.removeItem(key);
      setNote("Paid. Updating your order…");
      router.refresh();
    } else if (out.status === "rejected") {
      localStorage.removeItem(key);
      setNote(null);
      setError(out.reason);
    } else {
      setNote("Your payment is still being confirmed. Don't pay again. You can check again now or come back later.");
    }
  }, [key, router, settle]);

  useEffect(() => {
    setHasWallet(!!wallet());
    const saved = localStorage.getItem(key) as Hex | null;
    if (saved && !resumed.current) {
      resumed.current = true;
      setBusy(true);
      finishPayment(saved).finally(() => setBusy(false));
    }
  }, [key, finishPayment]);

  async function connect() {
    const eth = wallet();
    if (!eth) throw fail("No wallet found in this browser.");
    const [account] = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
    if (!account) throw fail("No wallet account was shared.");
    if (((await eth.request({ method: "eth_chainId" })) as string).toLowerCase() !== CELO_HEX) {
      try {
        await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CELO_HEX }] });
      } catch (e) {
        if ((e as { code?: number }).code !== 4902) throw e;
        await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: CELO_HEX, chainName: "Celo", nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 }, rpcUrls: ["https://forno.celo.org"], blockExplorerUrls: ["https://celoscan.io"] }] });
      }
      if (((await eth.request({ method: "eth_chainId" })) as string).toLowerCase() !== CELO_HEX) throw fail("Please switch your wallet to the Celo network.");
    }
    return { eth, account, reader: createPublicClient({ chain: celo, transport: custom(eth) }) };
  }

  const sender = (eth: EIP1193Provider, account: Address, tag: string) => celoWalletClient({ account, transport: custom(eth), code: tag });
  const balance = (reader: Awaited<ReturnType<typeof connect>>["reader"], token: Address, account: Address) =>
    reader.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account] });

  /** Starts the payment, but first looks on Celo in case this order was already paid. */
  async function prepare(): Promise<Intent | null> {
    const intent = await api<Intent>("", {});
    const now = intent.status === "paid" ? intent : await api<Intent>("");
    if (now.status !== "paid") return intent;
    router.refresh();
    return null;
  }

  async function sendNaira() {
    const intent = await prepare();
    if (!intent) return;
    const { eth, account, reader } = await connect();
    if (account.toLowerCase() === intent.payout.toLowerCase()) throw fail("This is the seller's own wallet. Pay from a different wallet.");
    const have = await balance(reader, CNGN, account);
    if (have < BigInt(intent.amountUnits)) throw fail(`This wallet has ${naira(have)} in digital naira on Celo. This order is ${naira(intent.amountUnits)}.`);
    setNote(`Confirm in your wallet: send ${naira(intent.amountUnits)} to ${storeName}.`);
    const hash = await sender(eth, account, intent.tag).sendTransaction({ to: CNGN, data: paymentData(intent.payout, BigInt(intent.amountUnits), intent.reference) } as never);
    localStorage.setItem(key, hash);
    await finishPayment(hash);
  }

  async function getDollarPrice() {
    const intent = await prepare();
    if (!intent) return;
    const { eth, account } = await connect();
    setNote("Getting today's price…");
    let result = await api<QuoteResult>("/quote", { taker: account });
    if (result.kind === "needs_proof") {
      setNote("Your wallet will ask you to sign a message. It proves the wallet is yours and moves no money.");
      const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
      const issuedAt = Date.now();
      const signature = await sender(eth, account, intent.tag).signTypedData({ account, ...proofOfFunds(account, nonce, issuedAt) } as never);
      result = await api<QuoteResult>("/quote", { taker: account, proof: { nonce, issuedAt, signature } });
    }
    if (result.kind !== "quoted") throw fail(result.kind === "unavailable" ? result.message : "Your wallet's signature wasn't accepted. Please try again.");
    setNote(null);
    setOffer({ quote: result.quote, intent, account });
  }

  async function convertAndPay() {
    if (!offer) return;
    const { quote, intent } = offer;
    const expired = () => Date.now() >= Date.parse(quote.expiresAt);
    const stale = "That price expired before it could be used. Get a new price; your dollars weren't taken.";
    const { eth, account, reader } = await connect();
    if (account.toLowerCase() !== offer.account.toLowerCase()) { setOffer(null); throw fail("Your wallet account changed. Get a new price."); }
    if (expired()) { setOffer(null); throw fail(stale); }
    const send = sender(eth, account, intent.tag);
    const need = BigInt(quote.payUnits);
    const approve = async (amount: bigint) => {
      const h = await send.sendTransaction({ to: USDT, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [quote.spender, amount] }) } as never);
      if ((await reader.waitForTransactionReceipt({ hash: h })).status !== "success") throw fail("The approval failed. Nothing was converted.");
    };
    const allowed = await reader.readContract({ address: USDT, abi: erc20Abi, functionName: "allowance", args: [account, quote.spender] });
    if (allowed < need) {
      setNote(`Confirm in your wallet: allow Textile FX to take exactly ${dollars(need)} USD₮.`);
      if (allowed > 0n) await approve(0n);
      await approve(need);
    }
    if (expired()) { setOffer(null); throw fail(stale); }
    setNote("Confirm in your wallet: convert your dollars to naira.");
    const swap = await send.sendTransaction({ to: quote.spender, data: quote.swapData } as never);
    setOffer(null);
    setNote("Converting…");
    if ((await reader.waitForTransactionReceipt({ hash: swap })).status !== "success") throw fail("The conversion failed, so your dollars weren't taken. Get a new price to try again.");
    const out = await settle("/conversion", swap);
    if (out.status === "rejected") throw fail(out.reason);
    setNote("Converted. One more step: send the naira to the seller.");
    try {
      await sendNaira();
    } catch (e) {
      throw fail(`${explain(e)} Your dollars are now digital naira in your wallet. Tap “Pay with digital naira” to finish.`);
    }
  }

  const run = (job: () => Promise<void>) => async () => {
    setBusy(true);
    setError(null);
    try { await job(); } catch (e) { setNote(null); setError(explain(e)); } finally { setBusy(false); }
  };

  function startOver() {
    if (!window.confirm("Only do this if your wallet shows the payment failed or was never sent. If it went through and you pay again, you pay twice. Start over?")) return;
    localStorage.removeItem(key);
    setUnconfirmed(null);
    setNote(null);
  }

  return (
    <div style={css("display:flex;flex-direction:column;gap:12px;padding:20px;border-radius:16px;border:1px solid #CFE3D6;background:#F6FAF7")}>
      <div style={css("display:flex;flex-direction:column;gap:6px")}>
        <h2 style={css("margin:0;font-size:18px;font-weight:600")}>Pay online now (optional)</h2>
        <p style={css("margin:0;font-size:14px;line-height:1.55;color:#4C5550")}>Send {totalLabel} straight to {storeName} from a crypto wallet on the Celo network. Or wait for them to contact you.</p>
      </div>

      {hasWallet === false && (
        <div style={css("display:flex;flex-direction:column;gap:10px;align-items:flex-start;font-size:14px;color:#4C5550;line-height:1.55")}>
          <span>To pay here, open this page inside your wallet app&apos;s browser (for example MetaMask).</span>
          <button type="button" onClick={() => navigator.clipboard.writeText(window.location.href).then(() => setCopied(true))} style={css(secondary)}>{copied ? "Link copied" : "Copy this page's link"}</button>
        </div>
      )}

      {unconfirmed && !busy && (
        <div style={css("display:flex;gap:10px;flex-wrap:wrap")}>
          <button type="button" onClick={run(() => finishPayment(unconfirmed))} style={css(primary)}>Check again</button>
          <a href={`https://celoscan.io/tx/${unconfirmed}`} target="_blank" rel="noopener noreferrer" style={{ ...css(secondary), textDecoration: "none" }}>See it on Celo ↗</a>
          <button type="button" onClick={startOver} style={css("background:none;border:none;color:#78817B;font-size:13px;text-decoration:underline;cursor:pointer")}>It never went through</button>
        </div>
      )}

      {hasWallet && !offer && !unconfirmed && (
        <div style={css("display:flex;gap:10px;flex-wrap:wrap")}>
          <button type="button" disabled={busy} onClick={run(sendNaira)} style={{ ...css(primary), opacity: busy ? 0.6 : 1 }}>Pay with digital naira</button>
          <button type="button" disabled={busy} onClick={run(getDollarPrice)} style={{ ...css(secondary), opacity: busy ? 0.6 : 1 }}>Pay with digital dollars</button>
        </div>
      )}

      {offer && (
        <div style={css("display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:12px;background:#FFFFFF;border:1px solid #E8ECE8")}>
          <span style={css("font-size:15px;line-height:1.5")}>You pay <b>{dollars(offer.quote.payUnits)} USD₮</b>. {storeName} receives <b>{naira(offer.intent.amountUnits)}</b>.</span>
          <span style={css("font-size:13px;color:#78817B;line-height:1.5")}>Price from Textile FX, fee included, held for about a minute. Your wallet will ask you to confirm up to three steps.</span>
          <div style={css("display:flex;gap:10px;flex-wrap:wrap")}>
            <button type="button" disabled={busy} onClick={run(convertAndPay)} style={{ ...css(primary), opacity: busy ? 0.6 : 1 }}>Convert and pay</button>
            <button type="button" disabled={busy} onClick={() => { setOffer(null); setNote(null); }} style={css(secondary)}>Cancel</button>
          </div>
        </div>
      )}

      {note && <div role="status" style={css("font-size:14px;line-height:1.5;color:#185C3B")}>{note}</div>}
      {error && <div role="alert" style={css("font-size:14px;line-height:1.5;padding:10px 12px;border-radius:10px;background:#FCEEEE;color:#8E2F2F")}>{error}</div>}
      <span style={css("font-size:12px;color:#78817B;line-height:1.5")}>Payments on Celo can&apos;t be reversed. Launchmate never holds your money.</span>
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import PayPanel from "@/components/store/PayPanel";
import { css } from "@/lib/css";
import { formatMinor } from "@/lib/money";
import { findPayment, getPayment, ORDER_CODE_RE, paymentsReady } from "@/server/payments";
import { getVisibleStore, isOpen } from "@/server/storefront";

export const dynamic = "force-dynamic";
export const metadata = { title: "Order sent", robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ slug: string; code: string }> }) {
  const p = await params;
  const store = await getVisibleStore(p.slug);
  if (!store) return null; // closed (or missing): order details are not read
  if (!ORDER_CODE_RE.test(p.code)) notFound();
  const [o] = await db.select().from(orders).where(and(eq(orders.code, p.code), eq(orders.businessId, store.id))).limit(1);
  if (!o) notFound();
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
  const first = o.customerName.split(/\s+/)[0];

  const started = await getPayment(o.id);
  const payment = started && (await findPayment(started)); // also catches a payment the browser never reported
  const paid = payment?.status === "paid";
  const cancelled = o.status === "cancelled";
  const canPay = !paid && !cancelled && isOpen(store) && paymentsReady(store);

  return (
    <div style={css("display:flex;flex-direction:column;gap:22px;max-width:560px")}>
      <div style={css("display:flex;flex-direction:column;gap:10px")}>
        <span style={css("width:44px;height:44px;border-radius:50%;background:#E9F4EE;color:#1F6B43;display:grid;place-items:center;font-size:20px")}>✓</span>
        <h1 style={css("margin:0;font-size:clamp(26px,3.4vw,34px);letter-spacing:-.025em;font-weight:600")}>Thank you, {first}.</h1>
        <p style={css("margin:0;font-size:16px;line-height:1.6;color:#4C5550")}>
          {cancelled ? (
            <>This order was cancelled. {paid ? <b>You paid for it, so contact {store.name} about your money.</b> : null}</>
          ) : paid ? (
            <><b>Your payment of {formatMinor(o.totalMinor, o.currency)} to {store.name} is confirmed.</b> They&apos;ll contact you on <b>{o.customerPhone}</b> to arrange delivery.</>
          ) : (
            <>Your order request has been sent to {store.name}. They&apos;ll contact you on <b>{o.customerPhone}</b> to confirm it and arrange {canPay ? "delivery" : "payment and delivery"}. <b>{payment ? "We haven't received a payment for this order yet." : canPay ? "Nothing is paid unless you send it yourself." : "You haven't been charged."}</b></>
          )}
        </p>
        {paid && payment?.txHash && <a href={`https://celoscan.io/tx/${payment.txHash}`} target="_blank" rel="noopener noreferrer" style={css("font-size:14px;color:#185C3B;font-weight:500")}>See the payment on Celo ↗</a>}
      </div>
      <div style={css("display:flex;flex-direction:column;gap:4px;padding:16px 18px;border-radius:14px;background:#F8FAF8;border:1px solid #E8ECE8")}>
        <span style={css("font-size:12px;color:#78817B")}>Your order code. Keep it.</span>
        <span style={css("font-family:var(--font-mono);font-size:24px;letter-spacing:.08em")}>{o.code}</span>
      </div>
      <div style={css("display:flex;flex-direction:column;border-top:1px solid #E8ECE8")}>
        {items.map((it) => (
          <div key={it.id} style={css("display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid #E8ECE8;font-size:15px")}>
            <span>{it.name} × {it.quantity}</span>
            <span style={css("font-family:var(--font-mono)")}>{formatMinor(it.unitPriceMinor * it.quantity, o.currency)}</span>
          </div>
        ))}
        <div style={css("display:flex;justify-content:space-between;padding:14px 0;font-weight:600;font-size:16px")}>
          <span>Total</span><span style={css("font-family:var(--font-mono)")}>{formatMinor(o.totalMinor, o.currency)}</span>
        </div>
      </div>
      {canPay && <PayPanel slug={p.slug} code={o.code} storeName={store.name} totalLabel={formatMinor(o.totalMinor, o.currency)} />}
      <Link href={`/s/${p.slug}`} style={css("font-size:14px;color:#185C3B;font-weight:500")}>← Back to the store</Link>
    </div>
  );
}

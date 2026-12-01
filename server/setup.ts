import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { and, count, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { agentMemory, orders, products } from "@/db/schema";
import { setupSteps } from "@/lib/setup";
import { paymentTag } from "@/server/payments";

const KEY = "setup";
interface Saved { addressChosenAt?: string; completedAt?: string }
interface Biz { id: string; status: string; currency: string; payoutAddress: string | null }

async function read(businessId: string): Promise<Saved> {
  const [row] = await db.select({ value: agentMemory.value }).from(agentMemory)
    .where(and(eq(agentMemory.businessId, businessId), eq(agentMemory.key, KEY))).limit(1);
  return (row?.value ?? {}) as Saved;
}

export async function saveSetup(businessId: string, change: Saved) {
  const value = { ...(await read(businessId)), ...change };
  await db.insert(agentMemory).values({ businessId, key: KEY, value, source: "owner" })
    .onConflictDoUpdate({ target: [agentMemory.businessId, agentMemory.key], set: { value, updatedAt: new Date() } });
}

/**
 * Where a seller is in setup. Once everything has been done it stays done: closing the store or
 * removing a wallet later never locks a seller out of their orders.
 */
export const getSetup = cache(async (business: Biz) => {
  const [saved, [{ published }], [{ placed }]] = await Promise.all([
    read(business.id),
    db.select({ published: count() }).from(products).where(and(eq(products.businessId, business.id), eq(products.status, "published"), isNotNull(products.priceMinor))),
    db.select({ placed: count() }).from(orders).where(eq(orders.businessId, business.id)),
  ]);
  const steps = setupSteps({
    publishedProducts: published,
    addressChosen: !!saved.addressChosenAt,
    open: business.status === "live",
    paymentsApply: business.currency === "NGN" && !!paymentTag(),
    payoutSet: !!business.payoutAddress,
  });
  let complete = !!saved.completedAt;
  if (!complete && steps.every((s) => s.done)) {
    await saveSetup(business.id, { completedAt: new Date().toISOString() });
    complete = true;
  }
  // Orders are never hidden from a seller who has some.
  return { steps, complete, ordersOpen: complete || placed > 0, published };
});

/** Page guard: sends an unfinished seller back to the setup steps. */
export async function requireSetup(business: Biz) {
  if (!(await getSetup(business)).complete) redirect("/setup");
}

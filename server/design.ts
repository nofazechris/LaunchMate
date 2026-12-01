import "server-only";
import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { agentMemory } from "@/db/schema";
import { readDesign, type StoreDesign } from "@/lib/store/design";

export const DESIGN_KEY = "store_design";

/** The saved look of a store, completed with defaults. Cached per request. */
export const getDesign = cache(async (businessId: string, about: string): Promise<StoreDesign> => {
  const [row] = await db.select({ value: agentMemory.value }).from(agentMemory)
    .where(and(eq(agentMemory.businessId, businessId), eq(agentMemory.key, DESIGN_KEY))).limit(1);
  return readDesign(row?.value, about);
});

export async function saveDesign(businessId: string, design: StoreDesign) {
  await db.insert(agentMemory).values({ businessId, key: DESIGN_KEY, value: design, source: "owner" })
    .onConflictDoUpdate({ target: [agentMemory.businessId, agentMemory.key], set: { value: design, source: "owner", updatedAt: new Date() } });
}

/** What the template suggestion is based on. */
export const aboutText = (b: { category: string | null; description: string | null }) => `${b.category ?? ""} ${b.description ?? ""}`;

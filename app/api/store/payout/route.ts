import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, businesses } from "@/db/schema";
import { isPayoutAddress } from "@/lib/pay/naira";
import { errorResponse, HttpError } from "@/server/authz";
import { requireOwnBusiness } from "@/server/products";

const schema = z.object({ address: z.string().trim().max(60).nullable() });

/** Set or remove where the seller's digital naira goes. Only the signed-in owner, and always recorded. */
export async function PATCH(req: Request) {
  try {
    const { user, business } = await requireOwnBusiness();
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Invalid request");
    const address = parsed.data.address || null;
    if (address) {
      if (business.currency !== "NGN") throw new HttpError(400, "Online payment is only available for naira stores.");
      if (!isPayoutAddress(address)) throw new HttpError(400, "That doesn't look like a correct wallet address. Copy it again from your wallet; it starts with 0x and has 42 characters.");
    }
    await db.update(businesses).set({ payoutAddress: address }).where(eq(businesses.id, business.id));
    await db.insert(auditLogs).values({ businessId: business.id, actorType: "user", actorId: user.id, action: address ? "payout.set" : "payout.removed", targetType: "business", targetId: business.id, metadata: { from: business.payoutAddress, to: address } });
    return Response.json({ address });
  } catch (e) { return errorResponse(e); }
}

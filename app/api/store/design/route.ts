import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, products } from "@/db/schema";
import { designSchema } from "@/lib/store/design";
import { errorResponse, HttpError } from "@/server/authz";
import { aboutText, getDesign, saveDesign } from "@/server/design";
import { requireOwnBusiness } from "@/server/products";

/** Change how the store looks. Only the fields sent are changed. Only the signed-in owner. */
export async function PATCH(req: Request) {
  try {
    const { user, business } = await requireOwnBusiness();
    const parsed = designSchema.partial().safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid design");
    const change = parsed.data;
    if (change.featuredProductId) {
      const [mine] = await db.select({ id: products.id }).from(products)
        .where(and(eq(products.id, change.featuredProductId), eq(products.businessId, business.id))).limit(1);
      if (!mine) throw new HttpError(400, "That product isn't in your store.");
    }
    const design = { ...(await getDesign(business.id, aboutText(business))), ...change };
    await saveDesign(business.id, design);
    await db.insert(auditLogs).values({ businessId: business.id, actorType: "user", actorId: user.id, action: "store.design", targetType: "business", targetId: business.id, metadata: { fields: Object.keys(change) } });
    return Response.json({ design });
  } catch (e) { return errorResponse(e); }
}

import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, businesses } from "@/db/schema";
import { ADDRESS_RE } from "@/lib/setup";
import { errorResponse, HttpError } from "@/server/authz";
import { requireOwnBusiness } from "@/server/products";
import { saveSetup } from "@/server/setup";

const schema = z.object({ address: z.string().trim().toLowerCase().regex(ADDRESS_RE, "Use 3 to 40 letters, numbers or dashes, for example ada-styles") });

/** Choose (or confirm) the store's link name. Only the signed-in owner; each name belongs to one store. */
export async function PATCH(req: Request) {
  try {
    const { user, business } = await requireOwnBusiness();
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid address");
    const slug = parsed.data.address;
    if (slug !== business.slug) {
      const [taken] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, slug)).limit(1);
      if (taken) throw new HttpError(409, "That address is taken. Try another.");
      try {
        await db.update(businesses).set({ slug }).where(eq(businesses.id, business.id));
      } catch (e) {
        if (/businesses_slug_uq|duplicate key/i.test(`${e instanceof Error ? e.message : ""} ${(e as { cause?: Error }).cause?.message ?? ""}`)) throw new HttpError(409, "That address is taken. Try another.");
        throw e;
      }
      await db.insert(auditLogs).values({ businessId: business.id, actorType: "user", actorId: user.id, action: "store.address", targetType: "business", targetId: business.id, metadata: { from: business.slug, to: slug } });
    }
    await saveSetup(business.id, { addressChosenAt: new Date().toISOString() });
    return Response.json({ address: slug });
  } catch (e) { return errorResponse(e); }
}

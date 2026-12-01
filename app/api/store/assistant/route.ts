import { db } from "@/db";
import { aiUsageEvents } from "@/db/schema";
import { formatMinor } from "@/lib/money";
import { createLimiter } from "@/lib/rate-limit";
import { errorResponse, HttpError } from "@/server/authz";
import { assistantReady, suggestArrangement } from "@/server/assistant";
import { requireOwnBusiness } from "@/server/products";
import { listPublished } from "@/server/storefront";

const perStore = createLimiter({ windowMs: 60 * 60_000, max: 10 });

/** Suggests how to arrange the store. It changes nothing: the seller reviews and applies it. */
export async function POST() {
  try {
    const { user, business } = await requireOwnBusiness();
    if (!assistantReady()) throw new HttpError(503, "The writing assistant isn't switched on yet.");
    const products = await listPublished(business.id);
    if (products.length === 0) throw new HttpError(400, "Publish at least one product with a price first.");
    if (!perStore.check(business.id).ok) throw new HttpError(429, "You've asked many times this hour. Please try again later.");

    const input = {
      name: business.name, category: business.category, description: business.description,
      products: products.slice(0, 30).map((p) => ({ id: p.id, name: p.name, category: p.category, price: formatMinor(p.priceMinor, p.currency), description: p.description, hasPhoto: p.photoIds.length > 0 })),
    };
    const log = { businessId: business.id, userId: user.id, taskType: "store.arrange" };
    try {
      const r = await suggestArrangement(input);
      await db.insert(aiUsageEvents).values({ ...log, provider: r.provider, model: r.model, inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, durationMs: r.usage.durationMs, success: true });
      return Response.json({ suggestion: r.suggestion });
    } catch (e) {
      console.error("store assistant failed", e instanceof Error ? e.message.slice(0, 200) : e);
      await db.insert(aiUsageEvents).values({ ...log, provider: process.env.AI_PROVIDER ?? "unknown", model: process.env.AI_MODEL ?? "unknown", success: false });
      throw new HttpError(502, "The assistant couldn't finish. Please try again.");
    }
  } catch (e) { return errorResponse(e); }
}

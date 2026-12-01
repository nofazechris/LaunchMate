import Link from "next/link";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { productAssets, products } from "@/db/schema";
import DesignStudio from "@/components/DesignStudio";
import { css } from "@/lib/css";
import { checkStore } from "@/lib/store/design";
import { requireSession } from "@/lib/session";
import { assistantReady } from "@/server/assistant";
import { getBusinessForUser } from "@/server/business";
import { aboutText, getDesign } from "@/server/design";

export const metadata = { title: "Store design · Launchmate" };

export default async function Page() {
  const { user } = await requireSession();
  const business = (await getBusinessForUser(user.id))!;
  const design = await getDesign(business.id, aboutText(business));
  const rows = await db.select().from(products).where(and(eq(products.businessId, business.id), ne(products.status, "archived"))).orderBy(desc(products.createdAt));
  const photos = await db.select({ id: productAssets.id, productId: productAssets.productId }).from(productAssets)
    .where(eq(productAssets.businessId, business.id)).orderBy(asc(productAssets.sortOrder), asc(productAssets.createdAt));
  const items = rows.map((p) => ({ ...p, photoIds: photos.filter((a) => a.productId === p.id).map((a) => a.id) }));
  const open = business.status === "live";

  return (
    <div style={css("padding:28px;display:flex;flex-direction:column;gap:16px;max-width:1180px;width:100%;animation:lmIn .35s ease-out")}>
      <div style={css("display:flex;flex-direction:column;gap:4px")}>
        <Link href="/store" style={css("font-size:13px;color:#5E6862")}>← Your store</Link>
        <h1 style={css("margin:0;font-size:26px;letter-spacing:-.02em;font-weight:600")}>Design your store</h1>
        <span style={css("font-size:14px;color:#78817B")}>Choose how it looks, then check it before you share the link.</span>
      </div>
      <DesignStudio
        slug={business.slug}
        saved={design}
        featurable={items.filter((p) => p.status === "published" && p.priceMinor !== null).map((p) => ({ id: p.id, name: p.name }))}
        findings={checkStore({ open, description: business.description, design, products: items })}
        assistantOn={assistantReady()}
      />
    </div>
  );
}

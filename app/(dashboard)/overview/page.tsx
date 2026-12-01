import Link from "next/link";
import { and, count, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { orders, productAssets, products } from "@/db/schema";
import { IsoBoxes, IsoScene } from "@/components/Iso";
import { boxes } from "@/lib/data";
import { css } from "@/lib/css";
import { requireSession } from "@/lib/session";
import { getBusinessForUser } from "@/server/business";
import { paymentTag } from "@/server/payments";
import { requireSetup } from "@/server/setup";

export const metadata = { title: "Overview · Launchmate" };

const card = "background:#FFFFFF;border:1px solid #E8ECE8;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px";

type Alert = { tone: "warn" | "info"; title: string; detail: string; href: string; cta: string };

const names = (list: string[]) => (list.length <= 3 ? list.join(", ") : `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function Page() {
  const { user } = await requireSession();
  const business = (await getBusinessForUser(user.id))!; // the dashboard layout guarantees one
  await requireSetup(business);

  const live = await db.select().from(products).where(and(eq(products.businessId, business.id), ne(products.status, "archived")));
  const withPhoto = new Set(
    (await db.selectDistinct({ id: productAssets.productId }).from(productAssets).where(eq(productAssets.businessId, business.id))).map((r) => r.id),
  );

  const [{ fresh }] = await db.select({ fresh: count() }).from(orders).where(and(eq(orders.businessId, business.id), eq(orders.status, "new")));
  const isOpen = business.status === "live";
  const published = live.filter((p) => p.status === "published" && p.priceMinor !== null);

  // What needs attention right now: computed from your real products each time you open this page.
  const physical = live.filter((p) => p.productType === "physical");
  const out = physical.filter((p) => p.quantityOnHand === 0);
  const low = physical.filter((p) => p.quantityOnHand > 0 && p.quantityOnHand <= p.lowStockThreshold);
  const noPrice = live.filter((p) => p.priceMinor === null);
  const noPhoto = live.filter((p) => !withPhoto.has(p.id));

  const alerts: Alert[] = [];
  if (fresh > 0) alerts.push({ tone: "warn", title: `${plural(fresh, "new order request", "new order requests")}`, detail: "A customer is waiting to hear from you.", href: "/orders", cta: "View orders" });
  if (!isOpen && published.length > 0) alerts.push({ tone: "info", title: "Your store is ready to open", detail: `${plural(published.length, "product is", "products are")} published. Open your store so customers can see ${published.length === 1 ? "it" : "them"}.`, href: "/store", cta: "Open store" });
  if (live.length === 0) alerts.push({ tone: "info", title: "Add your first product", detail: "Your store needs something to sell. It takes a minute: a name, a price, and a photo.", href: "/products/new", cta: "Add a product" });
  if (out.length) alerts.push({ tone: "warn", title: `${plural(out.length, "product is", "products are")} out of stock`, detail: names(out.map((p) => p.name)), href: "/products", cta: "Update stock" });
  if (low.length) alerts.push({ tone: "warn", title: `${plural(low.length, "product is", "products are")} running low`, detail: names(low.map((p) => `${p.name} (${p.quantityOnHand} left)`)), href: "/products", cta: "Review" });
  if (noPrice.length) alerts.push({ tone: "warn", title: `${plural(noPrice.length, "product has", "products have")} no price`, detail: `${names(noPrice.map((p) => p.name))}. Customers can't buy without a price.`, href: "/products", cta: "Add prices" });
  if (noPhoto.length) alerts.push({ tone: "info", title: `${plural(noPhoto.length, "product has", "products have")} no photo`, detail: `${names(noPhoto.map((p) => p.name))}. Clear photos help customers trust what they buy.`, href: "/products", cta: "Add photos" });
  if (!isOpen && published.length === 0) alerts.push({ tone: "warn", title: "Your store is closed", detail: "Publish a product with a price, then open your store.", href: "/products", cta: "Products" });
  if (!business.payoutAddress && business.currency === "NGN" && paymentTag()) alerts.push({ tone: "info", title: "Online payment is off", detail: "Add your wallet so customers can pay in digital naira.", href: "/store", cta: "Turn on" });


  const first = user.name.trim().split(/\s+/)[0];
  const scene = boxes(live.length > 0 ? 3 : 1, null);

  return (
    <div style={css("padding:28px;display:flex;flex-direction:column;gap:16px;max-width:1100px;width:100%;animation:lmIn .35s ease-out")}>
      <div style={css("display:flex;flex-direction:column;gap:4px")}>
        <h1 style={css("margin:0;font-size:26px;letter-spacing:-.02em;font-weight:600")}>Welcome, {first}</h1>
        <span style={css("font-size:14px;color:#78817B")}>Here is where {business.name} stands.</span>
      </div>

      <div style={css("display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px;align-items:start")}>
        <div style={css(card)}>
          <div style={css("display:flex;justify-content:space-between;align-items:center;gap:8px")}>
            <span style={css("font-size:17px;font-weight:600")}>{business.name}</span>
            <span style={{ fontSize: 12, padding: "3px 9px", borderRadius: 999, fontWeight: 500, background: isOpen ? "#E9F4EE" : "#FBF3E6", color: isOpen ? "#1F6B43" : "#8A5E1C" }}>{isOpen ? "Open" : "Closed"}</span>
          </div>
          <div style={css("display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px;font-size:13px")}>
            <div style={css("display:flex;flex-direction:column;gap:2px")}><span style={css("color:#78817B")}>Category</span><span>{business.category || "Not set"}</span></div>
            <div style={css("display:flex;flex-direction:column;gap:2px")}><span style={css("color:#78817B")}>Currency</span><span>{business.currency}</span></div>
            <div style={css("display:flex;flex-direction:column;gap:2px")}><span style={css("color:#78817B")}>Products</span><span style={css("font-family:var(--font-mono)")}>{live.length}</span></div>
          </div>
          <div style={css("font-size:13px;color:#5E6862;line-height:1.5;padding-top:10px;border-top:1px solid #F0F2F0")}>
            Your store link: <Link href={`/s/${business.slug}`} style={css("font-family:var(--font-mono);color:#202723;word-break:break-all")}>/s/{business.slug}</Link>
          </div>
        </div>

        <div aria-hidden style={css("position:relative;aspect-ratio:1/0.82;background:#FFFFFF;border:1px solid #E8ECE8;border-radius:16px;overflow:hidden;container-type:size")}>
          <IsoScene size={62} offset={8} transform="rotateX(58deg) rotateZ(45deg)" sway={14}>
            <IsoBoxes boxes={scene} variant="flat" />
          </IsoScene>
          <span style={css("position:absolute;left:12px;top:10px;font-size:12px;color:#5E6862;background:#FFFFFF;padding:3px 10px;border-radius:999px;border:1px solid #E8ECE8")}>Your store · taking shape</span>
        </div>
      </div>

      <div style={css(card)}>
        <div style={css("display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap")}>
          <span style={css("font-size:15px;font-weight:600")}>Needs your attention</span>
          <span style={css("font-size:12px;color:#78817B")}>Checked when you open this page</span>
        </div>
        {alerts.length === 0 ? (
          <div style={css("display:flex;gap:12px;align-items:center;font-size:14px;color:#1F6B43;background:#E9F4EE;border-radius:12px;padding:14px")}>
            <span aria-hidden>✓</span>Everything looks good right now. Nothing needs you.
          </div>
        ) : (
          alerts.map((a) => (
            <div key={a.title} style={css("display:flex;gap:14px;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:12px;background:#F8FAF8;flex-wrap:wrap")}>
              <span style={css("display:flex;gap:12px;align-items:flex-start;flex:1;min-width:220px")}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", marginTop: 6, flexShrink: 0, background: a.tone === "warn" ? "#C58B34" : "#4285B5" }} />
                <span style={css("display:flex;flex-direction:column;gap:2px")}>
                  <span style={css("font-size:14px;font-weight:500")}>{a.title}</span>
                  <span style={css("font-size:13px;color:#5E6862;line-height:1.45")}>{a.detail}</span>
                </span>
              </span>
              <Link href={a.href} className="hv-grey" style={css("font-size:13px;padding:7px 12px;border-radius:9px;border:1px solid #E8ECE8;background:#FFFFFF;color:#202723;white-space:nowrap")}>{a.cta}</Link>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

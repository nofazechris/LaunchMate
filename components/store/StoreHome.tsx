import Link from "next/link";
import ProductPhoto from "@/components/store/ProductPhoto";
import { css } from "@/lib/css";
import { formatMinor } from "@/lib/money";
import { isSoldOut, type StoreDesign } from "@/lib/store/design";

export interface HomeItem { id: string; name: string; category: string | null; priceMinor: number | null; currency: string; productType: string; quantityOnHand: number; photoIds: string[] }
interface Props { slug: string; storeName: string; description: string | null; design: StoreDesign; items: HomeItem[]; category: string | null }

const price = (p: HomeItem) => formatMinor(p.priceMinor, p.currency);
const title = "margin:0;font-family:var(--st-head);letter-spacing:-.02em;text-wrap:balance";
const intro = "margin:0;line-height:1.6;color:var(--st-muted);white-space:pre-wrap";

function Grid({ slug, items, template }: { slug: string; items: HomeItem[]; template: StoreDesign["template"] }) {
  const cols = { clean: "repeat(auto-fill,minmax(min(45%,230px),1fr))", boutique: "repeat(auto-fill,minmax(min(45%,280px),1fr))", market: "repeat(auto-fill,minmax(min(45%,200px),1fr))" }[template];
  return (
    <div id="products" style={{ display: "grid", gridTemplateColumns: cols, gap: template === "boutique" ? "clamp(20px,3vw,40px) clamp(12px,2vw,28px)" : "clamp(12px,2vw,22px)" }}>
      {items.map((p) => {
        const href = `/s/${slug}/p/${p.id}`;
        const soldOut = isSoldOut(p);
        if (template === "boutique") {
          return (
            <Link key={p.id} href={href} style={css("display:flex;flex-direction:column;gap:12px;color:var(--st-text);text-align:center")}>
              <ProductPhoto slug={slug} photoId={p.photoIds[0]} name={p.name} ratio="3/4" soldOut={soldOut} />
              <span style={css("display:flex;flex-direction:column;gap:4px")}>
                <span style={css("font-family:var(--st-head);font-size:17px;line-height:1.3")}>{p.name}</span>
                <span style={css("font-size:14px;color:var(--st-muted);letter-spacing:.03em")}>{price(p)}</span>
              </span>
            </Link>
          );
        }
        if (template === "market") {
          return (
            <Link key={p.id} href={href} style={css("display:flex;flex-direction:column;color:var(--st-text);background:#FFFFFF;border:1px solid var(--st-line);border-radius:var(--st-radius);overflow:hidden")}>
              <ProductPhoto slug={slug} photoId={p.photoIds[0]} name={p.name} soldOut={soldOut} radius="0" />
              <span style={css("display:flex;flex-direction:column;gap:6px;padding:10px 12px 14px")}>
                <span style={css("font-size:14px;line-height:1.35")}>{p.name}</span>
                <span style={css("font-size:16px;font-weight:700;color:var(--st-accent)")}>{price(p)}</span>
              </span>
            </Link>
          );
        }
        return (
          <Link key={p.id} href={href} style={css("display:flex;flex-direction:column;gap:10px;color:var(--st-text)")}>
            <ProductPhoto slug={slug} photoId={p.photoIds[0]} name={p.name} soldOut={soldOut} />
            <span style={css("display:flex;justify-content:space-between;gap:2px 10px;align-items:baseline;flex-wrap:wrap")}>
              <span style={css("font-size:15px;font-weight:500;line-height:1.3")}>{p.name}</span>
              <span style={css("font-family:var(--font-mono);font-size:14px;white-space:nowrap")}>{price(p)}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** The store's front page in the template its owner chose. */
export default function StoreHome({ slug, storeName, description, design, items, category }: Props) {
  const headline = design.headline || storeName;
  const about = design.about || description;

  if (design.template === "boutique") {
    const hero = items.find((p) => p.photoIds.length > 0);
    return (
      <div style={css("display:flex;flex-direction:column;gap:clamp(36px,6vw,72px)")}>
        <section style={css("display:flex;flex-wrap:wrap;gap:clamp(20px,5vw,64px);align-items:center")}>
          <div style={css("flex:1 1 300px;display:flex;flex-direction:column;gap:18px;align-items:flex-start;padding:clamp(8px,3vw,40px) 0")}>
            <h1 style={css(`${title};font-size:clamp(36px,6vw,72px);line-height:1.04;font-weight:500`)}>{headline}</h1>
            {about && <p style={css(`${intro};font-size:clamp(15px,1.5vw,18px);max-width:460px`)}>{about}</p>}
            <a href="#products" style={css("background:var(--st-accent);color:#FFFFFF;padding:14px 28px;border-radius:var(--st-radius);font-size:13px;letter-spacing:.14em;text-transform:uppercase")}>Shop now</a>
          </div>
          {hero && (
            <Link href={`/s/${slug}/p/${hero.id}`} style={css("flex:1 1 300px;max-width:520px;display:block")}>
              <ProductPhoto slug={slug} photoId={hero.photoIds[0]} name={hero.name} ratio="4/5" soldOut={isSoldOut(hero)} />
            </Link>
          )}
        </section>
        <Grid slug={slug} items={items} template="boutique" />
      </div>
    );
  }

  if (design.template === "market") {
    const categories = [...new Set(items.map((p) => p.category?.trim()).filter((c): c is string => !!c))];
    const chosen = category && categories.includes(category) ? category : null;
    const chip = (label: string, href: string, on: boolean) => (
      <Link key={label} href={href} scroll={false} aria-current={on ? "true" : undefined} style={{ ...css("flex-shrink:0;font-size:13px;padding:8px 15px;border-radius:999px;border:1px solid var(--st-line)"), background: on ? "var(--st-accent)" : "#FFFFFF", color: on ? "#FFFFFF" : "var(--st-text)" }}>{label}</Link>
    );
    return (
      <div style={css("display:flex;flex-direction:column;gap:18px")}>
        <section style={css("display:flex;flex-direction:column;gap:8px;background:#FFFFFF;border:1px solid var(--st-line);border-left:5px solid var(--st-accent);border-radius:var(--st-radius);padding:clamp(16px,3vw,28px)")}>
          <h1 style={css(`${title};font-size:clamp(24px,3.6vw,38px);line-height:1.12;font-weight:700`)}>{headline}</h1>
          {about && <p style={css(`${intro};font-size:15px;max-width:640px`)}>{about}</p>}
        </section>
        {categories.length > 1 && (
          <nav aria-label="Categories" style={css("display:flex;gap:8px;overflow-x:auto;padding-bottom:4px")}>
            {chip("All", `/s/${slug}`, !chosen)}
            {categories.map((c) => chip(c, `/s/${slug}?c=${encodeURIComponent(c)}`, chosen === c))}
          </nav>
        )}
        <Grid slug={slug} items={chosen ? items.filter((p) => p.category?.trim() === chosen) : items} template="market" />
      </div>
    );
  }

  return (
    <div style={css("display:flex;flex-direction:column;gap:clamp(24px,4vw,40px)")}>
      <section style={css("display:flex;flex-direction:column;gap:10px;padding:clamp(8px,2vw,24px) 0")}>
        <h1 style={css(`${title};font-size:clamp(30px,4.5vw,52px);line-height:1.05;font-weight:600`)}>{headline}</h1>
        {about && <p style={css(`${intro};font-size:clamp(15px,1.4vw,18px);max-width:640px`)}>{about}</p>}
      </section>
      <Grid slug={slug} items={items} template="clean" />
    </div>
  );
}

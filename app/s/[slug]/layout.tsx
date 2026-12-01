import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CartLink } from "@/components/store/StoreWidgets";
import { css } from "@/lib/css";
import { themeVars } from "@/lib/store/design";
import { whatsappDigits } from "@/lib/orders";
import { aboutText, getDesign } from "@/server/design";
import { getStore, isOpen, viewerOwns } from "@/server/storefront";

type Props = { children: React.ReactNode; params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await getStore((await params).slug);
  if (!store || !isOpen(store)) return { title: "Store", robots: { index: false } };
  return { title: store.name, description: store.description ?? `Shop at ${store.name}` };
}

/** Frame shared by every page of a store. A closed store is invisible to the public; its owner sees a preview. */
export default async function StoreLayout({ children, params }: Props) {
  const slug = (await params).slug;
  const store = await getStore(slug);
  if (!store) notFound();

  const open = isOpen(store);
  const owner = await viewerOwns(store.id);

  if (!open && !owner) {
    return (
      <div style={css("min-height:100vh;display:grid;place-items:center;padding:24px;background:#FFFFFF;text-align:center")}>
        <div style={css("display:flex;flex-direction:column;gap:10px;max-width:420px")}>
          <h1 style={css("margin:0;font-size:26px;letter-spacing:-.02em;font-weight:600")}>{store.name}</h1>
          <p style={css("margin:0;color:#5E6862;line-height:1.5")}>This store isn&apos;t open yet. Please check back soon.</p>
        </div>
      </div>
    );
  }

  const design = await getDesign(store.id, aboutText(store));
  const market = design.template === "market";
  const boutique = design.template === "boutique";
  const wa = design.whatsapp && `https://wa.me/${whatsappDigits(design.whatsapp)}?text=${encodeURIComponent(`Hello ${store.name}, I have a question about your store.`)}`;

  return (
    <div style={{ ...css("min-height:100vh;background:var(--st-bg);color:var(--st-text);display:flex;flex-direction:column"), ...themeVars(design) }}>
      {!open && (
        <div role="note" style={css("background:#FBF3E6;color:#6B4A14;border-bottom:1px solid #EAD9BC;padding:8px 16px;font-size:13px;text-align:center")}>
          Preview: only you can see this. Your store isn&apos;t open to customers yet. <Link href="/store" style={css("color:#6B4A14;text-decoration:underline;font-weight:500")}>Open your store</Link>
        </div>
      )}
      {design.announcement && <div style={{ ...css("padding:9px 16px;font-size:13px;text-align:center;color:#FFFFFF"), background: market ? "var(--st-text)" : "var(--st-accent)" }}>{design.announcement}</div>}
      <header style={{ borderBottom: "1px solid var(--st-line)", background: market ? "var(--st-accent)" : "transparent", color: market ? "#FFFFFF" : "var(--st-text)" }}>
        <div style={{ ...css("max-width:1100px;margin:0 auto;padding:12px clamp(16px,3vw,28px);min-height:64px;display:grid;align-items:center;gap:16px"), gridTemplateColumns: boutique ? "56px 1fr 56px" : "1fr auto" }}>
          {boutique && <span />}
          <Link href={`/s/${slug}`} style={{ ...css("color:inherit;font-family:var(--st-head);overflow-wrap:anywhere"), ...(boutique ? { textAlign: "center", fontSize: 20, letterSpacing: ".16em", textTransform: "uppercase" } : { fontWeight: market ? 700 : 600, fontSize: 18 }) }}>{store.name}</Link>
          <span style={css("justify-self:end")}><CartLink slug={slug} /></span>
        </div>
      </header>
      <main style={css("flex:1;max-width:1100px;width:100%;margin:0 auto;padding:clamp(20px,4vw,40px) clamp(16px,3vw,28px)")}>{children}</main>
      <footer style={css("border-top:1px solid var(--st-line);padding:28px 20px;display:flex;flex-direction:column;gap:14px;align-items:center;text-align:center;font-size:12px;color:var(--st-muted)")}>
        {(wa || design.instagram) && (
          <div style={css("display:flex;gap:10px;flex-wrap:wrap;justify-content:center;align-items:center;font-size:14px")}>
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" style={css("background:var(--st-accent);color:#FFFFFF;padding:11px 20px;border-radius:999px;font-weight:500")}>Chat on WhatsApp</a>}
            {design.instagram && <a href={`https://instagram.com/${design.instagram}`} target="_blank" rel="noopener noreferrer" style={css("color:var(--st-text);padding:11px 8px")}>Instagram: @{design.instagram}</a>}
          </div>
        )}
        <span>{store.name} · Store powered by <Link href="/" style={css("color:var(--st-muted)")}>Launchmate</Link></span>
      </footer>
    </div>
  );
}

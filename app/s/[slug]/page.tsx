import { css } from "@/lib/css";
import { arrange } from "@/lib/store/design";
import StoreHome from "@/components/store/StoreHome";
import { aboutText, getDesign } from "@/server/design";
import { getVisibleStore, listPublished } from "@/server/storefront";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ c?: string | string[] }> }) {
  const slug = (await params).slug;
  const store = await getVisibleStore(slug);
  if (!store) return null; // closed (or missing): the layout shows the notice, and no product data is read
  const design = await getDesign(store.id, aboutText(store));
  const items = arrange(await listPublished(store.id), design.featuredProductId);
  const asked = (await searchParams).c;

  if (items.length === 0) return <p style={css("color:var(--st-muted);text-align:center;padding:48px 0")}>New products are coming soon.</p>;
  return <StoreHome slug={slug} storeName={store.name} description={store.description} design={design} items={items} category={typeof asked === "string" ? asked : null} />;
}

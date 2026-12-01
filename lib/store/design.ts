import { z } from "zod";
import { normalizePhone } from "@/lib/orders";

/** How a seller's public store looks. Pure rules shared by the storefront, the design screen and tests. */

export const TEMPLATES = {
  clean: { name: "Clean", about: "Simple and light. Works for anything." },
  boutique: { name: "Boutique", about: "Large photos and elegant lettering, for fashion and beauty." },
  market: { name: "Market", about: "Bold colour and many items at a glance, with categories." },
} as const;
export type TemplateId = keyof typeof TEMPLATES;

/** Every colour here is dark enough for white text on top of it. */
export const ACCENTS = {
  forest: { name: "Green", hex: "#26734D" },
  ink: { name: "Black", hex: "#202723" },
  wine: { name: "Wine", hex: "#8A2E4D" },
  royal: { name: "Blue", hex: "#2E4A9E" },
  clay: { name: "Terracotta", hex: "#A8481F" },
  plum: { name: "Purple", hex: "#5B3A8E" },
} as const;
export type AccentId = keyof typeof ACCENTS;

const templateId = z.enum(Object.keys(TEMPLATES) as [TemplateId, ...TemplateId[]]);
const accentId = z.enum(Object.keys(ACCENTS) as [AccentId, ...AccentId[]]);

/** "@my.shop", "instagram.com/my.shop/" → "my.shop". */
export const instagramHandle = (raw: string) =>
  raw.trim().replace(/^https?:\/\//i, "").replace(/^(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, "");

export const designSchema = z.object({
  template: templateId,
  accent: accentId,
  headline: z.string().trim().max(80, "Keep the headline under 80 characters"),
  about: z.string().trim().max(400, "Keep the introduction under 400 characters"),
  announcement: z.string().trim().max(120, "Keep the announcement under 120 characters"),
  whatsapp: z.string().trim().max(30).transform((v, ctx) => {
    if (!v) return "";
    const phone = normalizePhone(v);
    if (!phone) ctx.addIssue({ code: "custom", message: "Enter a valid WhatsApp number, for example 0803 123 4567" });
    return phone ?? "";
  }),
  instagram: z.string().max(100).transform((v, ctx) => {
    const h = instagramHandle(v);
    if (h && !/^[A-Za-z0-9._]{1,30}$/.test(h)) ctx.addIssue({ code: "custom", message: "That Instagram name doesn't look right" });
    return h;
  }),
  featuredProductId: z.string().uuid().nullable(),
});
export type StoreDesign = z.infer<typeof designSchema>;

export function suggestedTemplate(about: string): TemplateId {
  if (/fashion|cloth|wear|dress|outfit|beauty|skin|hair|jewel|bag|shoe/i.test(about)) return "boutique";
  if (/food|grocer|snack|drink|phone|electronic|gadget|supermarket|wholesale/i.test(about)) return "market";
  return "clean";
}

/** A complete design from whatever was saved; a missing or damaged field falls back to its default. */
export function readDesign(saved: unknown, about = ""): StoreDesign {
  const out: StoreDesign = { template: suggestedTemplate(about), accent: "forest", headline: "", about: "", announcement: "", whatsapp: "", instagram: "", featuredProductId: null };
  const raw = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  for (const key of Object.keys(designSchema.shape) as (keyof StoreDesign)[]) {
    const r = designSchema.shape[key].safeParse(raw[key]);
    if (r.success) (out as Record<string, unknown>)[key] = r.data;
  }
  return out;
}

const SERIF = "'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif";

/** CSS variables every storefront screen reads. */
export function themeVars(d: Pick<StoreDesign, "template" | "accent">): Record<string, string> {
  const base = {
    clean: { bg: "#FFFFFF", soft: "#F3F5F2", text: "#202723", muted: "#5E6862", line: "#E8ECE8", radius: "16px", head: "var(--font-sans)" },
    boutique: { bg: "#FBF7F2", soft: "#F1E9DF", text: "#231F1B", muted: "#6B625A", line: "#E9DFD3", radius: "4px", head: SERIF },
    market: { bg: "#F6F7F5", soft: "#ECEFEB", text: "#1D231F", muted: "#5E6862", line: "#E3E7E3", radius: "12px", head: "var(--font-sans)" },
  }[d.template];
  return {
    "--st-bg": base.bg, "--st-soft": base.soft, "--st-text": base.text, "--st-muted": base.muted, "--st-line": base.line,
    "--st-radius": base.radius, "--st-head": base.head, "--st-accent": ACCENTS[d.accent].hex,
  };
}

export interface ShelfItem { id: string; productType: string; quantityOnHand: number; photoIds: string[] }

export const isSoldOut = (p: Pick<ShelfItem, "productType" | "quantityOnHand">) => p.productType === "physical" && p.quantityOnHand === 0;

/**
 * Shop-window order: the featured item first, then what can be bought and has a photo, then the
 * rest; sold-out items last. Within each group the given order (newest first) is kept.
 */
export function arrange<T extends ShelfItem>(items: T[], featuredId: string | null): T[] {
  const rank = (p: T) => (isSoldOut(p) ? 4 : 0) + (p.photoIds.length ? 0 : 2) + (p.id === featuredId && !isSoldOut(p) ? -1 : 0);
  return [...items].sort((a, b) => rank(a) - rank(b));
}

export interface CheckProduct extends ShelfItem { name: string; description: string | null; priceMinor: number | null; status: string }
export interface Finding { level: "fix" | "tip"; title: string; detail: string; href: string; action: string }

const list = (names: string[]) => (names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`);

/** What would make a shared store link look unfinished. Plain rules on the seller's real data. */
export function checkStore(input: { open: boolean; description: string | null; design: StoreDesign; products: CheckProduct[] }): Finding[] {
  const out: Finding[] = [];
  const add = (level: Finding["level"], title: string, detail: string, href: string, action: string) => out.push({ level, title, detail, href, action });
  const shown = input.products.filter((p) => p.status === "published" && p.priceMinor !== null);

  if (shown.length === 0) add("fix", "Your store is empty", "Publish at least one product with a price.", "/products/new", "Add a product");
  const noPhoto = shown.filter((p) => p.photoIds.length === 0);
  if (noPhoto.length) add("fix", "Some products have no photo", list(noPhoto.map((p) => p.name)), "/products", "Add photos");
  if (shown.length && shown.every(isSoldOut)) add("fix", "Everything is sold out", "Add stock so customers can buy.", "/products", "Update stock");
  const hidden = input.products.filter((p) => p.status === "draft");
  if (hidden.length) add("tip", "Some products are still hidden", list(hidden.map((p) => p.name)), "/products", "Review");
  if (shown.length > 0 && shown.length < 4) add("tip", "Add a few more products", `A store looks fuller with at least 4. You have ${shown.length}.`, "/products/new", "Add a product");
  const bare = shown.filter((p) => !p.description || p.description.trim().length < 20);
  if (bare.length) add("tip", "Describe your products", `Say what it is, sizes or colours: ${list(bare.map((p) => p.name))}`, "/products", "Add descriptions");
  const shouting = shown.filter((p) => p.name.length > 4 && p.name === p.name.toUpperCase() && /[A-Z]{3}/.test(p.name));
  if (shouting.length) add("tip", "Names in all capitals", `Normal letters are easier to read: ${list(shouting.map((p) => p.name))}`, "/products", "Rename");
  if (!input.design.about && !input.description) add("tip", "Introduce your store", "Tell visitors what you sell in a sentence or two.", "/store/design", "Write it");
  if (!input.design.whatsapp) add("fix", "No way to chat with you", "Add your WhatsApp number so customers can ask questions.", "/store/design", "Add number");
  if (!input.open && shown.length > 0) add("tip", "Your store is closed", "Customers see nothing until you open it.", "/store", "Open store");
  return out;
}

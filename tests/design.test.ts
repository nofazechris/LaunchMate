import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, checkStore, designSchema, readDesign, suggestedTemplate, themeVars, ACCENTS, TEMPLATES, type CheckProduct } from "../lib/store/design";
import { arrangePrompt, readSuggestion, suggestionSchema, type AssistantInput } from "../lib/store/assistant";
import { openAiCompatible } from "../lib/ai/openai-compatible";

const product = (id: string, over: Partial<CheckProduct> = {}): CheckProduct => ({
  id, name: `Item ${id}`, description: "A long enough description of the item.", priceMinor: 1000, status: "published", productType: "physical", quantityOnHand: 3, photoIds: ["p"], ...over,
});

test("design: damaged or missing settings fall back, good ones are kept", () => {
  assert.deepEqual(readDesign(null, "Clothing and fashion").template, "boutique");
  const d = readDesign({ template: "market", accent: "neon", headline: 7, instagram: "https://www.instagram.com/ada.styles/?x=1", whatsapp: "0803 123 4567" });
  assert.equal(d.template, "market");
  assert.equal(d.accent, "forest");
  assert.equal(d.headline, "");
  assert.equal(d.instagram, "ada.styles");
  assert.equal(d.whatsapp, "+2348031234567");
  assert.equal(suggestedTemplate("Food and drinks"), "market");
  assert.equal(suggestedTemplate("Something else"), "clean");
});

test("design: unsafe values are refused", () => {
  for (const bad of [{ template: "x" }, { accent: "#fff;}" }, { whatsapp: "call me" }, { instagram: "a b<script>" }, { headline: "x".repeat(81) }, { featuredProductId: "1" }]) {
    assert.equal(designSchema.partial().safeParse(bad).success, false, JSON.stringify(bad).slice(0, 40));
  }
  for (const t of Object.keys(TEMPLATES)) for (const a of Object.keys(ACCENTS)) {
    assert.match(themeVars({ template: t as never, accent: a as never })["--st-accent"], /^#[0-9A-F]{6}$/i);
  }
});

test("shop window: featured first, buyable with photos next, sold out last", () => {
  const items = [product("sold", { quantityOnHand: 0 }), product("nophoto", { photoIds: [] }), product("a"), product("star"), product("digital", { productType: "digital", quantityOnHand: 0 })];
  assert.deepEqual(arrange(items, "star").map((p) => p.id), ["star", "a", "digital", "nophoto", "sold"]);
  assert.equal(arrange(items, "sold").at(-1)!.id, "sold", "a sold-out item is never promoted");
});

test("store check: finds what makes a link look unfinished, and stays quiet when it's fine", () => {
  const design = readDesign({ whatsapp: "08031234567", about: "We sell things." });
  assert.deepEqual(checkStore({ open: true, description: null, design, products: ["1", "2", "3", "4"].map((i) => product(i)) }), []);
  const empty = checkStore({ open: false, description: null, design: readDesign(null), products: [] });
  assert.ok(empty.some((f) => f.title === "Your store is empty" && f.level === "fix"));
  const messy = checkStore({ open: false, description: null, design: readDesign(null), products: [product("1", { name: "BIG GOWN", description: null, photoIds: [] }), product("2", { status: "draft" })] });
  for (const t of ["Some products have no photo", "Describe your products", "Names in all capitals", "No way to chat with you", "Some products are still hidden", "Your store is closed"]) assert.ok(messy.some((f) => f.title === t), t);
});

const input: AssistantInput = {
  name: "Ada Styles", category: "Fashion", description: null,
  products: [
    { id: "a", name: "Ankara gown", category: "Dresses", price: "₦15,000", description: null, hasPhoto: true },
    { id: "b", name: "Scarf", category: null, price: "₦2,000", description: "A scarf the seller already described well.", hasPhoto: false },
  ],
};

test("assistant: the question carries product text only, and forbids invented facts", () => {
  const [system, user] = arrangePrompt(input);
  assert.match(system.content, /Never invent facts/);
  const sent = JSON.parse(user.content);
  assert.deepEqual(Object.keys(sent.store), ["name", "category", "description", "products"]);
  assert.equal(sent.store.products[0].needsDescription, true);
});

test("assistant: answers are limited to this store's products and missing descriptions", () => {
  const raw = suggestionSchema.parse({
    template: "boutique", accent: "wine", headline: "H".repeat(200), about: "About.", featuredProductId: "b",
    descriptions: [{ id: "a", description: "An Ankara gown." }, { id: "a", description: "Again." }, { id: "b", description: "Overwrite!" }, { id: "zz", description: "Not ours." }],
  });
  const s = readSuggestion(raw, input);
  assert.equal(s.headline.length, 80);
  assert.equal(s.featuredProductId, null, "can't feature a product without a photo");
  assert.deepEqual(s.descriptions, [{ id: "a", name: "Ankara gown", description: "An Ankara gown." }]);
  assert.equal(suggestionSchema.safeParse({ template: "casino", accent: "wine", headline: "x", about: "y" }).success, false);
});

test("assistant: reads a provider reply, even inside a code fence", async () => {
  const realFetch = globalThis.fetch;
  const answer = { template: "clean", accent: "ink", headline: "Hello", about: "We sell." };
  globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: "```json\n" + JSON.stringify(answer) + "\n```" } }] }), { status: 200 })) as typeof fetch;
  try {
    const ai = openAiCompatible({ id: "stub", baseUrl: "https://example.invalid/v1", apiKey: "k", model: "m" });
    const { data } = await ai.generateStructuredOutput(arrangePrompt(input), suggestionSchema);
    assert.equal(data.headline, "Hello");
  } finally { globalThis.fetch = realFetch; }
});

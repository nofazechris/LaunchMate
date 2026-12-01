/**
 * The steps every seller completes before the rest of the dashboard opens. Pure rules: the
 * server supplies the facts, and nothing is ticked by hand.
 */
export interface SetupFacts {
  publishedProducts: number;
  addressChosen: boolean;
  open: boolean;
  /** False when online payment can't be offered (not a naira store, or not configured), so it can't be required. */
  paymentsApply: boolean;
  payoutSet: boolean;
}

export type StepId = "products" | "address" | "open" | "payments";
export interface Step { id: StepId; title: string; note: string; done: boolean; locked: boolean }

export function setupSteps(f: SetupFacts): Step[] {
  const list: Omit<Step, "locked">[] = [
    { id: "products", title: "Add your products", note: "Add at least one product with a price, and publish it. A photo makes it sell.", done: f.publishedProducts > 0 },
    { id: "address", title: "Choose your store address", note: "This is the link you share with customers.", done: f.addressChosen },
    { id: "open", title: "Open your store and start selling", note: "Customers can see your products and send you orders.", done: f.open },
    ...(f.paymentsApply ? [{ id: "payments" as const, title: "Take payments in your store", note: "Customers pay digital naira straight to your wallet.", done: f.payoutSet }] : []),
  ];
  // One step at a time: a step is locked until every step before it is done.
  return list.map((s, i) => ({ ...s, locked: !s.done && list.slice(0, i).some((p) => !p.done) }));
}

/** "My Shop!" → "my-shop", for the store address box. */
export const toAddress = (raw: string) => raw.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40);
export const ADDRESS_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

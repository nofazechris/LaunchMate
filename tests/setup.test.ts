import assert from "node:assert/strict";
import { test } from "node:test";
import { ADDRESS_RE, setupSteps, toAddress, type SetupFacts } from "../lib/setup";

const none: SetupFacts = { publishedProducts: 0, addressChosen: false, open: false, paymentsApply: true, payoutSet: false };

test("setup: four steps in order, one open at a time", () => {
  const s = setupSteps(none);
  assert.deepEqual(s.map((x) => x.id), ["products", "address", "open", "payments"]);
  assert.deepEqual(s.map((x) => x.locked), [false, true, true, true]);
  assert.deepEqual(setupSteps({ ...none, publishedProducts: 1 }).map((x) => x.locked), [false, false, true, true]);
  assert.ok(setupSteps({ publishedProducts: 2, addressChosen: true, open: true, paymentsApply: true, payoutSet: true }).every((x) => x.done && !x.locked));
});

test("setup: work already done stays ticked even if an earlier step isn't", () => {
  const s = setupSteps({ ...none, open: true });
  assert.equal(s[2].done, true);
  assert.equal(s[2].locked, false);
  assert.equal(s[3].locked, true);
});

test("setup: payment is only required where it can be offered", () => {
  assert.equal(setupSteps({ ...none, paymentsApply: false }).some((x) => x.id === "payments"), false);
});

test("store address: typed names become safe links", () => {
  assert.equal(toAddress("Ada's Styles & Co!"), "ada-s-styles-co-");
  assert.equal(toAddress("  ---Bola"), "bola");
  for (const ok of ["ada-styles", "abc", "shop2"]) assert.ok(ADDRESS_RE.test(ok), ok);
  for (const bad of ["ab", "-abc", "abc-", "a b c", "ABC", "a/../b", "x".repeat(41)]) assert.equal(ADDRESS_RE.test(bad), false, bad);
});

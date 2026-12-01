import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { toDataSuffix } from "@celo/attribution-tags";
import { concatHex, custom, encodeAbiParameters, encodeEventTopics, erc20Abi, getAddress, toHex, type Address, type Hex, type Log } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { celoPublicClient, celoWalletClient } from "../lib/chain/celo";
import { CNGN, TEXTILE_SPENDERS, USDT, isPayoutAddress, judgeConversion, judgePayment, nairaUnits, paymentData, type ChainReceipt } from "../lib/pay/naira";
import { proofOfFunds, readQuote, requestQuote } from "../lib/pay/textile";

const live = process.env.RUN_LIVE_TESTS !== "1" && "needs network: run `npm run test:live`";

const CODE = "celo_b02f2c0e5298";
const wallet = () => privateKeyToAccount(generatePrivateKey()).address;
const SELLER = wallet(), BUYER = wallet(), STRANGER = wallet();
const REF = randomBytes(16).toString("hex");
const UNITS = nairaUnits(1_500_000); // ₦15,000

function transfer(token: Address, from: Address, to: Address, value: bigint): Log {
  return {
    address: token,
    topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from, to } }),
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
    blockHash: null, blockNumber: null, logIndex: null, transactionHash: null, transactionIndex: null, removed: false,
  } as unknown as Log;
}
const mined = (...logs: Log[]): ChainReceipt => ({ status: "success", logs });
const input = (tagged = true): Hex => {
  const data = paymentData(SELLER, UNITS, REF);
  return tagged ? concatHex([data, toDataSuffix(CODE)]) : data;
};
const expected = { units: UNITS, payouts: [SELLER], reference: REF, code: CODE };
const tx = (over: Partial<{ from: string; to: string; input: Hex }> = {}) => ({ from: BUYER, to: CNGN as string, input: input(), ...over });

test("kobo become cNGN units exactly: ₦1 = 1 cNGN", () => {
  assert.equal(nairaUnits(100), 1_000_000n);
  assert.equal(nairaUnits(250_050), 2_500_500_000n); // ₦2,500.50
  for (const bad of [0, -100, 1.5, Number.MAX_SAFE_INTEGER + 2]) assert.throws(() => nairaUnits(bad));
});

test("a payout address must be a correct wallet, not a typo, zero or a token contract", () => {
  assert.equal(isPayoutAddress(SELLER), true);
  assert.equal(isPayoutAddress(SELLER.toLowerCase()), true);
  const flipped = SELLER.replace(/[a-f]/, (c) => c.toUpperCase());
  const typo = flipped === SELLER ? SELLER.replace(/[A-F]/, (c) => c.toLowerCase()) : flipped;
  assert.equal(isPayoutAddress(typo), false, "wrong checksum");
  for (const bad of ["0x0000000000000000000000000000000000000000", CNGN, USDT, TEXTILE_SPENDERS[0], "0x1234", "seller.eth", ""]) assert.equal(isPayoutAddress(bad), false, bad);
});

test("a matching transfer pays the order, and the tag is noticed", () => {
  const v = judgePayment(tx(), mined(transfer(CNGN, BUYER, SELLER, UNITS)), expected);
  assert.deepEqual(v, { ok: true, payer: BUYER, tagged: true });
  const untagged = judgePayment(tx({ input: input(false) }), mined(transfer(CNGN, BUYER, SELLER, UNITS)), expected);
  assert.equal(untagged.ok && untagged.tagged, false);
});

test("nothing else counts as payment", () => {
  const good = transfer(CNGN, BUYER, SELLER, UNITS);
  const refused = (name: string, t: ReturnType<typeof tx>, r: ChainReceipt) => assert.equal(judgePayment(t, r, expected).ok, false, name);
  refused("failed transaction", tx(), { status: "reverted", logs: [good] });
  refused("made for another order", tx({ input: paymentData(SELLER, UNITS, randomBytes(16).toString("hex")) }), mined(good));
  refused("too little", tx(), mined(transfer(CNGN, BUYER, SELLER, UNITS - 1n)));
  refused("too much is not silently accepted", tx(), mined(transfer(CNGN, BUYER, SELLER, UNITS + 1n)));
  refused("another token", tx(), mined(transfer(USDT, BUYER, SELLER, UNITS)));
  refused("a look-alike token", tx(), mined(transfer(wallet(), BUYER, SELLER, UNITS)));
  refused("sent to someone else", tx(), mined(transfer(CNGN, BUYER, STRANGER, UNITS)));
  refused("seller paying themselves", tx({ from: SELLER }), mined(transfer(CNGN, SELLER, SELLER, UNITS)));
  refused("no transfer at all", tx(), mined());
});

test("the browser's wallet client sends reference then tag, and the server accepts exactly that", async () => {
  let sent: { to: string; data: Hex } | null = null;
  const provider = {
    request: async ({ method, params }: { method: string; params?: unknown[] }) => {
      if (method === "eth_chainId") return "0xa4ec";
      if (method === "eth_sendTransaction") { sent = params![0] as { to: string; data: Hex }; return `0x${"11".repeat(32)}`; }
      throw new Error(`unexpected ${method}`);
    },
  };
  const client = celoWalletClient({ account: BUYER, transport: custom(provider), code: CODE });
  await client.sendTransaction({ to: CNGN, data: paymentData(SELLER, UNITS, REF) } as never);
  assert.ok(sent);
  const { to, data } = sent as { to: string; data: Hex };
  assert.equal(data, input(true));
  assert.equal(judgePayment({ from: BUYER, to, input: data }, mined(transfer(CNGN, BUYER, SELLER, UNITS)), expected).ok, true);
});

test("a conversion counts only when Textile turned this wallet's dollars into enough naira", () => {
  const spender = TEXTILE_SPENDERS[0];
  const data = concatHex(["0x12345678", toDataSuffix(CODE)]);
  const want = { taker: BUYER, units: UNITS, code: CODE };
  const swap = (over = {}) => ({ from: BUYER, to: spender as string, input: data, ...over });
  const logs = mined(transfer(USDT, BUYER, STRANGER, 10_400_000n), transfer(CNGN, STRANGER, BUYER, UNITS));
  assert.deepEqual(judgeConversion(swap(), logs, want), { ok: true, received: UNITS, spent: 10_400_000n, tagged: true });
  assert.equal(judgeConversion(swap({ to: STRANGER }), logs, want).ok, false, "not Textile");
  assert.equal(judgeConversion(swap({ from: STRANGER }), logs, want).ok, false, "another wallet");
  assert.equal(judgeConversion(swap(), mined(transfer(CNGN, STRANGER, BUYER, UNITS)), want).ok, false, "no dollars spent");
  assert.equal(judgeConversion(swap(), mined(transfer(USDT, BUYER, STRANGER, 1n), transfer(CNGN, STRANGER, BUYER, UNITS - 1n)), want).ok, false, "short");
  assert.equal(judgeConversion(swap(), { status: "reverted", logs: logs.logs }, want).ok, false);
});

test("Textile replies are only used when safe", () => {
  const spender = TEXTILE_SPENDERS[0];
  const want = { units: UNITS, taker: BUYER };
  const reply = (quote = {}, swap = {}) => ({
    data: {
      rfqId: "rfq_abc", status: "quoted",
      quote: { buyAmount: UNITS.toString(), takerPays: "10400000", expiresAt: new Date(Date.now() + 30_000).toISOString(), reactor: spender, taker: BUYER, ...quote },
      transactions: { swap: { to: spender, data: "0x1234", value: "0", chainId: 42220, ...swap } },
    },
  });
  assert.equal(readQuote(200, reply(), want).kind, "quoted");
  assert.equal(readQuote(401, { error: { details: { reason: "proof_of_control_required" } } }, want).kind, "needs_proof");
  const unsafe: [string, unknown][] = [
    ["unknown spender", reply({ reactor: STRANGER }, { to: STRANGER })],
    ["swap sent elsewhere", reply({}, { to: STRANGER })],
    ["asks for native money", reply({}, { value: "1" })],
    ["too little naira", reply({ buyAmount: (UNITS - 1n).toString() })],
    ["someone else's quote", reply({ taker: STRANGER })],
    ["nonsense", { data: { status: "quoted" } }],
    ["no quote", { data: { status: "no_quote", reason: "no_makers_online" } }],
  ];
  for (const [name, body] of unsafe) assert.equal(readQuote(200, body, want).kind, "unavailable", name);
  const small = readQuote(400, { error: { message: "buyAmount is below the RFQ minimum (1000000 atomic units)" } }, want);
  assert.ok(small.kind === "unavailable" && /too small/.test(small.message));
});

/* ── read-only checks against Celo mainnet and Textile; nothing is sent or spent ── */

// A real cNGN transfer mined on Celo mainnet (block 84239667) that carries extra bytes after the transfer.
const REAL = "0xb823d98603f9ff79550eac2f650828f972f9753e0b0b3a7a52d6c171e01edf61";

test("LIVE: a real cNGN transfer is read and judged correctly", { skip: live }, async () => {
  const client = celoPublicClient();
  const [t, r] = await Promise.all([client.getTransaction({ hash: REAL }), client.getTransactionReceipt({ hash: REAL })]);
  const to = getAddress(`0x${t.input.slice(34, 74)}`);
  const units = BigInt(`0x${t.input.slice(74, 138)}`);
  const extra = t.input.slice(138, 170); // its own trailing bytes stand in for an order reference
  const want = { units, payouts: [to], reference: extra, code: CODE };
  assert.equal(judgePayment(t, r, want).ok, true);
  assert.equal(judgePayment(t, r, { ...want, reference: REF }).ok, false);
  assert.equal(judgePayment(t, r, { ...want, units: units + 1n }).ok, false);
});

test("LIVE: the cNGN contract accepts a transfer carrying our reference and tag", { skip: live }, async () => {
  const client = celoPublicClient();
  const t = await client.getTransaction({ hash: REAL });
  const holder = getAddress(`0x${t.input.slice(34, 74)}`);
  const balance = await client.readContract({ address: CNGN, abi: erc20Abi, functionName: "balanceOf", args: [holder] });
  const amount = balance > 0n ? 1n : 0n;
  const res = await client.call({ account: balance > 0n ? holder : BUYER, to: CNGN, data: concatHex([paymentData(SELLER, amount, REF), toDataSuffix(CODE)]) });
  assert.equal(res.data, `0x${"0".repeat(63)}1`);
});

test("LIVE: Textile asks for proof, accepts our signature, and refuses an empty wallet", { skip: live }, async () => {
  const account = privateKeyToAccount(generatePrivateKey()); // throwaway, holds nothing
  const want = { units: nairaUnits(1_500_000), taker: account.address };
  const first = await requestQuote(want);
  assert.equal(first.kind, "needs_proof");
  const nonce = toHex(randomBytes(32));
  const issuedAt = Date.now();
  const signature = await account.signTypedData(proofOfFunds(account.address, nonce, issuedAt));
  const second = await requestQuote({ ...want, proof: { nonce, issuedAt, signature } });
  assert.equal(second.kind, "unavailable");
  assert.match(second.kind === "unavailable" ? second.message : "", /doesn't hold enough/);
});

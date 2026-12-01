/**
 * TEST ONLY. Real money can't be sent from a test, so this points a TEST store's pending payment at
 * a real, unrelated cNGN transfer already on Celo mainnet, to exercise the server's on-chain
 * checks end to end. It refuses to touch any store that isn't a test store. Run the cleanup
 * script afterwards: it removes the resulting rows, including evidence.
 *
 *   node --env-file=.env.local scripts/e2e/point-test-order-at-real-transfer.mjs <ORDER_CODE>
 */
import { neon } from "@neondatabase/serverless";
import { createPublicClient, getAddress, http } from "viem";
import { celo } from "viem/chains";

const TX = "0xb823d98603f9ff79550eac2f650828f972f9753e0b0b3a7a52d6c171e01edf61";
const code = process.argv[2];
const sql = neon(process.env.DATABASE_URL);
const t = await createPublicClient({ chain: celo, transport: http("https://forno.celo.org") }).getTransaction({ hash: TX });
const payout = getAddress(`0x${t.input.slice(34, 74)}`);
const units = BigInt(`0x${t.input.slice(74, 138)}`).toString();
const reference = t.input.slice(138, 170);
const rows = await sql`
  update order_payments p set reference = ${reference}, amount_units = ${units}, payout_addresses = ${JSON.stringify([payout])}::jsonb,
    scanned_block = ${Number(t.blockNumber) - 1}, checked_at = null
  from orders o join businesses b on b.id = o.business_id
  where p.order_id = o.id and o.code = ${code} and b.slug in ('store-test-a', 'store-test-b') and p.status = 'awaiting'
  returning p.id`;
console.log(JSON.stringify({ updated: rows.length, txHash: TX }));
if (rows.length !== 1) process.exit(1);

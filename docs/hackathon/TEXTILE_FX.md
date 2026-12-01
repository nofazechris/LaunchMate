# Textile FX: Stablecoin Corridors (the main track)

**Status (1 Dec 2026): checkout BUILT and tested without money. No real payment or conversion has been made, so nothing is Verified.**

## The job
A Nigerian seller gets paid in naira, even when the buyer pays in dollars. Launchmate gets the price, builds the transactions, checks Celo, marks the order paid and shows the seller.

## How it works
1. The seller adds a Celo wallet on the Store page (`PATCH /api/store/payout`). Money goes straight to it; Launchmate never holds funds.
2. The shopper places an order, then chooses **digital naira** or **digital dollars** on the order page.
3. Naira: the shopper's wallet sends cNGN `transfer(seller, amount)`, followed by a per-order reference and our attribution tag. ₦1 = 1 cNGN.
4. Dollars: a firm "exact output" quote from Textile RFQ v2 (`lib/pay/textile.ts`) for exactly the order amount in cNGN. The shopper approves the exact USD₮ amount and settles the swap on Textile's contract (tagged by our wallet client), then sends the naira as in step 3.
5. The server marks the order paid only after reading Celo: successful transaction, this order's reference, the exact cNGN amount into the seller's address, not the seller paying themselves, hash never used before (`lib/pay/naira.ts`, `server/payments.ts`). If the browser closes early, the server finds the transfer in the chain's logs.

Checks on every quote: the spender must be Textile's published reactor or vault executor on Celo, the swap must call that same contract with no native value, and the quote must be for the asking wallet and for at least the order amount.

## Track requirements
| Requirement | State |
|---|---|
| Tagged Textile FX conversion on Celo mainnet, used in the product flow | Built; **not yet performed** |
| Payment in a local stablecoin to a recipient outside the team | Built; **not yet performed** |
| ERC-8004 identity | Script ready; **not registered** |

Scoring is 25% each: execution, value, traction from independent users (repeat use counts more), named user.

## What has been tested (no money moved)
- Unit tests: amounts, address checks, accepting and refusing transactions, refusing unsafe quotes, the exact bytes the browser sends.
- Against Celo mainnet (read-only): a real cNGN transfer judged correctly; the cNGN contract accepts a transfer carrying reference and tag (simulated call).
- Against Textile (read-only): it asks for proof of funds, accepts our signature format and refuses an empty wallet.
- `npm run e2e:payments`: the API and screens against the real database, using a real unrelated mainnet transfer to exercise the paid path on a test order. The cleanup script removes the resulting rows.
- Browser, with a stand-in wallet: the transaction the order page builds, and the signature request for dollar payment.

**Not tested:** a real wallet app, a real swap, a real payment, MiniPay.

## First real payment
1. Deploy (docs/DEPLOY.md) with `ATTRIBUTION_CODE` set.
2. The seller adds their own wallet on the Store page.
3. A buyer opens the order page inside a wallet app's browser (for example MetaMask), holding USD₮ and a little CELO for fees. The order must be at least about ₦1,500 (Textile's minimum is about $1).
4. Choose **Pay with digital dollars** and approve each step.
5. Open both transactions on Celoscan, check the tag (`verifyTx`), and record them below.

A payment by a team member, or from a wallet the team funded, can show the flow works but does **not** count as independent traction.

## Evidence log
| Date/time | Track | Task | Network / chain ID | Wallet | Tx hash | Provider confirmation | Outcome | Link | Counts? |
|---|---|---|---|---|---|---|---|---|---|
| _none yet_ | | | | | | | | | |

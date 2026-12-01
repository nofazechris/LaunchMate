# Track selection

One project may enter all four tracks and win in up to two (event page, re-read 1 Dec 2026). **Launchmate's main track is Stablecoin Corridors (Textile FX)**, because sellers are paid in naira. Agent Vault is secondary and is claimed only if its requirements are met. Nothing is verified on mainnet yet.

| Track | Decision | Why |
|---|---|---|
| Self Agent ID — Verified Agent Payments | **Blocked** | Needs a chip passport; owner cannot obtain one before 7 Dec. Gate code kept; track not claimed unless organizers say otherwise |
| Agent Vault — Online & Onchain Checkouts | Secondary | Website sign-in without seeing the password + a real x402 payment; no Self registration needed (**confirmed by admins 24 Nov 2026**: Self field is only required for the Self track) |
| Altana Agent Wallets | Not implemented, not entered | Needs a real onchain session-key; do not simulate caps in app code |
| Stablecoin Corridors (Textile FX) | **Primary (chosen 1 Dec)** | Built; needs a real tagged cNGN conversion and a naira payment to an outside seller. See TEXTILE_FX.md |

Judging (published): Self Agent ID and Agent Vault — integration quality 30%, innovation/value 30%, named user + real job 25%, real use 15%.

## Before building each integration
Read the sponsor docs, identify SDK/API version, auth/approval needs, network/contracts, and what "success" means. Record findings in the track's evidence file. Nothing is to be invented: no SDK methods, endpoints or contract addresses that are not in official docs.

## Facts taken from the official event page (24 Nov 2026) — re-verify before use
- Celo mainnet only counts. Tag must be in every counted tx; x402 payments carry no tag, so register the PayTo address instead.
- Timeline: AskBots review 24 Nov and 4 Dec (posted as GitHub issues on our repo); submissions close 7 Dec 09:00 GMT.

# TailScope

TailScope is a Solana long-tail pool screener with a risk-first decision log, built for the Superteam Earn Long Tail hackathon track. Screen pools by liquidity, volume, and age, inspect the base token and the underlying risk rules, and record a Watch, Pass, or Investigate decision with a timestamped snapshot. The decision log stays in the browser and can be exported as JSON.

## Live demo

**https://eggcloud.fun:8443/** — runs in demo mode on a dated CoinGecko API snapshot (2026-12-07), so it works with no API key. Set `COINGECKO_API_KEY` (see Setup) to run the same build against live data.

## Setup

1. Run `npm install`.
2. For live mode, optionally set `COINGECKO_API_KEY` in `.env.local` using `.env.example` as a template. The key is used by the server.
3. Run `npm run dev` and open the local address printed by Next.js.

Without a key, TailScope runs in demo mode on bundled real CoinGecko API snapshots captured on December 7, 2026. Duplicate pools retain the megafilter record. Demo pool ages use the UTC timestamp in the captured top-pools error envelope as a fixed reference for the capture window. The error envelope is archived and the demo top pools are derived from the bundled lists by base-token ID. The captured Quantum Inu (QI) token record includes metadata such as its name, symbol, and address. The five token-side risk rules have no inputs in the snapshot. The pictured QI pool scores 3 of 8 rules using pool liquidity, age, and buy/sell counts. Wallet PnL in demo mode is labeled as a sample and shows the sample wallet address.

## How CoinGecko API is used

Live calls go through Next.js route handlers to the CoinGecko Pro API.

| Endpoint | Use |
| --- | --- |
| `/onchain/megafilter?networks=solana&page=1` | First page of Solana pools for the screener |
| `/onchain/networks/solana/trending_pools` | Trending pools merged into the screener by pool ID |
| `/onchain/networks/solana/tokens/{address}/info` | Token metadata and token-derived risk inputs |
| `/onchain/networks/solana/tokens/{address}/top_pools` | Top pools for the selected base token |
| `/onchain/wallets/{address}/pnl?networks=solana` | Realized and unrealized PnL, token count, and per-token stats for the connected wallet |

## How Solana is used

Pool and token data come from CoinGecko's Solana onchain network coverage. TailScope connects to Phantom through its injected Solana provider to get a public address for read-only wallet PnL. The wallet flow requests no signatures.

## Risk rules

| Rule | Trigger threshold |
| --- | --- |
| Mint authority not renounced | Present and different from `no` |
| Freeze authority present | Present and different from `no` |
| Low holder count | Fewer than 500 holders |
| Holder concentration | Top 10 holders own more than 50% |
| Low GT Score | Below 40 |
| Low liquidity | Below $25,000 |
| Brand-new pool | Younger than 24 hours |
| Buy/sell imbalance | In 24 hours, max(buys, sells) / max(1, min(buys, sells)) is at least 2.5 |

Missing inputs produce **NO DATA** and are excluded from the scored rules. With zero scored rules the level is **Unavailable**. With at least one scored rule, zero triggered rules means **Low**, one or two means **Medium**, and three or more means **High**. Partial coverage is shown with the number of rules scored.

## Screenshots

All displayed values are from the demo snapshot.

**Pool screener** — merged CoinGecko megafilter + trending pools for Solana, with filters and sorting:

![Pool screener](docs/screenshots/01-screener.png)

**Token risk panel** — every rule shows the snapshot value, its threshold, and its status:

![Risk panel](docs/screenshots/02-risk-panel.png)

**Decision log and wallet PnL** — Watch / Pass / Investigate decisions with a numeric snapshot, plus sample wallet PnL:

![Decision log and wallet](docs/screenshots/03-log-and-wallet.png)

**Risk panel, second token (QI)**:

![Risk panel for QI](docs/screenshots/04-risk-panel-qi-token.png)

Data by CoinGecko.

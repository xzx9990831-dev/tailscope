import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { snapshotNote, snapshotTime, type Mode, type ObservedPool, type Pool, type Token, type Wallet } from "./model";
import { arrayOf, isRecord, isScalar, isString, optional, shape } from "./validation";

const sampleToken = "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ";
const megafilter = "/onchain/megafilter?networks=solana&page=1";
const trending = "/onchain/networks/solana/trending_pools";
const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

const nonemptyText = (value: unknown) => isString(value) && value.trim().length > 0;
const text = optional(isString);
const scalar = optional(isScalar);
const h24 = optional(shape({ h24: scalar }));
const relationship = optional(shape({ data: optional(shape({ id: text })) }));
const poolList = arrayOf(shape({
  id: value => isString(value) && value.length > 0,
  attributes: optional(shape({
    name: text, address: text, base_token_price_usd: scalar, price_change_percentage: h24,
    volume_usd: h24, reserve_in_usd: scalar, fdv_usd: scalar, pool_created_at: text,
    transactions: optional(shape({ h24: optional(shape({ buys: scalar, sells: scalar })) })),
  })),
  relationships: optional(shape({ base_token: relationship, dex: relationship })),
}));

const tokenInfo = shape({
  id: nonemptyText,
  type: value => value === "token",
  attributes: shape({
    address: text, name: text, symbol: text, gt_score: scalar,
    gt_score_details: optional(value => isRecord(value) && Object.values(value).every(isScalar)),
    holders: optional(shape({
      count: scalar, distribution_percentage: optional(shape({ top_10: scalar })),
    })),
    mint_authority: text, freeze_authority: text, developer_holding_percentage: scalar,
    is_honeypot: optional(value => isString(value) || typeof value === "boolean"),
  }),
});

const walletPnl = shape({
  id: nonemptyText,
  type: value => value === "wallet_pnl",
  attributes: shape({
    wallet_address: nonemptyText, total_realized_pnl_usd: scalar, total_unrealized_pnl_usd: scalar,
    total_tokens: scalar, token_stats: optional(arrayOf(isRecord)),
  }),
});

export function mode(): Mode {
  return process.env.COINGECKO_API_KEY?.trim() ? "live" : "demo";
}

export function validAddress(address: string) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return false;
  let decoded = BigInt(0);
  for (const digit of address) decoded = decoded * BigInt(58) + BigInt(alphabet.indexOf(digit));
  let bytes = address.match(/^1+/)?.[0].length ?? 0;
  for (; decoded > BigInt(0); decoded >>= BigInt(8)) bytes++;
  return bytes === 32;
}

type Observation<T> = { data: T; observedAt: string };

function decode<T>(payload: unknown, check: (value: unknown) => boolean): T {
  if (!isRecord(payload) || !Object.hasOwn(payload, "data")) throw new Error("Malformed CoinGecko response");
  if (!check(payload.data)) throw new Error("Malformed CoinGecko data");
  return payload.data as T;
}

async function live<T>(path: string, check: (value: unknown) => boolean): Promise<Observation<T>> {
  const response = await fetch(`https://pro-api.coingecko.com/api/v3${path}`, {
    headers: { "x-cg-pro-api-key": process.env.COINGECKO_API_KEY?.trim() ?? "" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
    redirect: "error",
  });
  const observedAt = new Date().toISOString();
  if (!response.ok) throw new Error("CoinGecko data unavailable");
  return { data: decode<T>(await response.json(), check), observedAt };
}

async function fixture<T>(filename: string, check: (value: unknown) => boolean): Promise<Observation<T>> {
  const payload: unknown = JSON.parse(await readFile(join(process.cwd(), "fixtures", filename), "utf8"));
  return { data: decode<T>(payload, check), observedAt: new Date(snapshotTime).toISOString() };
}

function sourceError(result: PromiseSettledResult<unknown>, message: string) {
  return result.status === "rejected" ? message : null;
}

export async function pools(mode: Mode) {
  const [filtered, popular] = await Promise.allSettled(mode === "live"
    ? [live<Pool[]>(megafilter, poolList), live<Pool[]>(trending, poolList)]
    : [fixture<Pool[]>("megafilter-solana-p1.json", poolList), fixture<Pool[]>("trending-pools-solana.json", poolList)]);
  if (filtered.status === "rejected" && popular.status === "rejected") throw new Error("Pool data unavailable");
  const merged = new Map<string, ObservedPool>();
  for (const [source, result] of [["megafilter", filtered], ["trending", popular]] as const) {
    if (result.status === "rejected") continue;
    for (const pool of result.value.data) {
      if (!merged.has(pool.id)) merged.set(pool.id, { ...pool, source, observedAt: result.value.observedAt });
    }
  }
  return {
    mode, snapshotNote: mode === "demo" ? snapshotNote : null, pools: [...merged.values()],
    errors: {
      megafilter: sourceError(filtered, "Megafilter pools could not be loaded."),
      trending: sourceError(popular, "Trending pools could not be loaded."),
    },
  };
}

export async function token(mode: Mode, address: string) {
  const path = `/onchain/networks/solana/tokens/${address}`;
  const matchesToken = shape({
    id: value => value === `solana_${address}`,
    attributes: shape({ address: optional(value => value === address) }),
  });
  const [info, topPools] = await Promise.allSettled([
    mode === "live" ? live<Token>(`${path}/info`, value => tokenInfo(value) && matchesToken(value))
      : address === sampleToken ? fixture<Token>("token-info-sample.json", tokenInfo) : null,
    mode === "live" ? live<Pool[]>(`${path}/pools`, poolList).then(result => ({ data: result.data, warning: null }))
      : pools(mode).then(list => ({
        data: list.pools.filter(pool => pool.relationships?.base_token?.data?.id === `solana_${address}`),
        warning: Object.values(list.errors).some(Boolean) ? "Some demo top pools could not be loaded." : null,
      })),
  ]);
  if (info.status === "rejected" && topPools.status === "rejected") throw new Error("Token data unavailable");
  const observedInfo = info.status === "fulfilled" ? info.value : null;
  return {
    mode, info: observedInfo?.data ?? null,
    infoObservedAt: observedInfo?.data ? observedInfo.observedAt : null,
    topPools: topPools.status === "fulfilled" ? topPools.value.data : [],
    errors: {
      info: sourceError(info, "Token data could not be loaded."),
      topPools: topPools.status === "fulfilled" ? topPools.value.warning : "Top pools lookup failed.",
    },
  };
}

export async function wallet(mode: Mode, address: string) {
  const matchesWallet = shape({
    id: value => value === address,
    attributes: shape({ wallet_address: value => value === address }),
  });
  const pnl = mode === "demo"
    ? await fixture<Wallet>("wallet-pnl-sample.json", walletPnl)
    : await live<Wallet>(`/onchain/wallets/${address}/pnl?networks=solana`, value => walletPnl(value) && matchesWallet(value));
  return { mode, pnl: pnl.data };
}

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { snapshotNote, type Mode, type Pool, type Token, type Wallet } from "./model";

const sampleToken = "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ";
const megafilter = "/onchain/megafilter?networks=solana&page=1";
const trending = "/onchain/networks/solana/trending_pools";

export function mode(): Mode {
  return process.env.COINGECKO_API_KEY?.trim() ? "live" : "demo";
}

export function validAddress(address: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
}

async function live<T>(path: string): Promise<T | null> {
  const response = await fetch(`https://pro-api.coingecko.com/api/v3${path}`, {
    headers: { "x-cg-pro-api-key": process.env.COINGECKO_API_KEY!.trim() },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
    redirect: "error",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("CoinGecko data unavailable");
  return (await response.json()).data ?? null;
}

async function fixture<T>(filename: string): Promise<T> {
  return JSON.parse(await readFile(join(process.cwd(), "fixtures", filename), "utf8")).data;
}

export async function pools(mode: Mode) {
  const [filtered, popular] = await Promise.all(mode === "live"
    ? [live<Pool[]>(megafilter), live<Pool[]>(trending)]
    : [fixture<Pool[]>("megafilter-solana-p1.json"), fixture<Pool[]>("trending-pools-solana.json")]);
  if (!Array.isArray(filtered) || !Array.isArray(popular)) throw new Error("Pool data unavailable");
  const merged = new Map<string, Pool>();
  for (const [source, list] of [["megafilter", filtered], ["trending", popular]] as const) {
    for (const pool of list) {
      if (pool.id && !merged.has(pool.id)) merged.set(pool.id, { ...pool, source });
    }
  }
  return { mode, snapshotNote: mode === "demo" ? snapshotNote : null, pools: [...merged.values()] };
}

export async function token(mode: Mode, address: string) {
  if (mode === "demo") {
    const [info, list] = await Promise.all([
      address === sampleToken ? fixture<Token>("token-info-sample.json") : null,
      pools(mode),
    ]);
    return {
      mode, info,
      topPools: list.pools.filter(pool => pool.relationships?.base_token?.data?.id === `solana_${address}`),
    };
  }
  const path = `/onchain/networks/solana/tokens/${address}`;
  const [info, topPools] = await Promise.all([live<Token>(`${path}/info`), live<Pool[]>(`${path}/top_pools`)]);
  return { mode, info, topPools: topPools ?? [] };
}

export async function wallet(mode: Mode, address: string) {
  const pnl = mode === "demo"
    ? await fixture<Wallet>("wallet-pnl-sample.json")
    : await live<Wallet>(`/onchain/wallets/${address}/pnl?networks=solana`);
  return { mode, pnl };
}

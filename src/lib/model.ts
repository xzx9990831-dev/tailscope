export type Mode = "live" | "demo";
export type Scalar = string | number | null;
type Relationship = { data?: { id?: string } | null };

export type Pool = {
  id: string;
  source?: "megafilter" | "trending";
  attributes?: {
    name?: string;
    address?: string;
    base_token_price_usd?: Scalar;
    price_change_percentage?: { h24?: Scalar };
    volume_usd?: { h24?: Scalar };
    reserve_in_usd?: Scalar;
    transactions?: { h24?: { buys?: Scalar; sells?: Scalar } };
    pool_created_at?: string;
    fdv_usd?: Scalar;
  };
  relationships?: { base_token?: Relationship; dex?: Relationship };
};

export type ObservedPool = Pool & { observedAt: string };

export type Token = {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    symbol?: string;
    gt_score?: Scalar;
    gt_score_details?: Record<string, Scalar>;
    holders?: { count?: Scalar; distribution_percentage?: { top_10?: Scalar } };
    mint_authority?: string | null;
    freeze_authority?: string | null;
    developer_holding_percentage?: Scalar;
    is_honeypot?: string | boolean | null;
  };
};

export type Wallet = {
  attributes?: {
    wallet_address?: string;
    total_realized_pnl_usd?: Scalar;
    total_unrealized_pnl_usd?: Scalar;
    total_tokens?: Scalar;
    token_stats?: Record<string, unknown>[];
  };
};

export const snapshotNote = "Demo data — CoinGecko API snapshot · 2026-12-07";
export const snapshotTime = Date.parse("2026-12-07T05:08:57.111Z");
export const day = 86_400_000;

export function numeric(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function tokenAddress(pool: Pool) {
  const id = pool.relationships?.base_token?.data?.id;
  return id?.startsWith("solana_") ? id.slice(7) || null : null;
}

export function stats(pool: Pool, now: number) {
  const a = pool.attributes;
  const buys = numeric(a?.transactions?.h24?.buys);
  const sells = numeric(a?.transactions?.h24?.sells);
  const created = Date.parse(a?.pool_created_at ?? "");
  return {
    price: a?.base_token_price_usd ?? null,
    liquidity: a?.reserve_in_usd ?? null,
    volume24h: a?.volume_usd?.h24 ?? null,
    change24h: a?.price_change_percentage?.h24 ?? null,
    fdv: a?.fdv_usd ?? null,
    buys,
    sells,
    txns: buys === null || sells === null ? null : numeric(buys + sells),
    age: Number.isFinite(created) && now >= created ? now - created : null,
  };
}

export type RiskLevel = "Unavailable" | "Low" | "Medium" | "High";
export type RuleStatus = "NO DATA" | "TRIGGERED" | "OK";
type RiskRule = { name: string; value: Scalar; threshold: string; status: RuleStatus };

export function riskLevel(scored: number, triggered: number): RiskLevel {
  if (scored === 0) return "Unavailable";
  if (triggered >= 3) return "High";
  return triggered > 0 ? "Medium" : "Low";
}

export function riskLabel(level: RiskLevel, scored: number, total: number) {
  return scored < total ? `${level} · ${scored}/${total} rules scored` : level;
}

export function risk(pool: Pool, token: Token | null, now: number) {
  const a = token?.attributes;
  const { liquidity, age, buys, sells } = stats(pool, now);
  const holders = numeric(a?.holders?.count);
  const concentration = numeric(a?.holders?.distribution_percentage?.top_10);
  const score = numeric(a?.gt_score);
  const reserve = numeric(liquidity);
  const ratio = buys === null || sells === null ? null : Math.max(buys, sells) / Math.max(1, Math.min(buys, sells));
  const rule = (name: string, value: string | number | null, threshold: string, triggered: boolean): RiskRule => ({
    name, value, threshold,
    status: value === null ? "NO DATA" : triggered ? "TRIGGERED" : "OK",
  });
  const rules = [
    rule("Mint authority not renounced", a?.mint_authority || null, "Present and ≠ no", a?.mint_authority !== "no"),
    rule("Freeze authority present", a?.freeze_authority || null, "Present and ≠ no", a?.freeze_authority !== "no"),
    rule("Low holder count", holders, "< 500", holders !== null && holders < 500),
    rule("Holder concentration", concentration === null ? null : `${concentration}%`, "> 50%", concentration !== null && concentration > 50),
    rule("Low GT Score", score, "< 40", score !== null && score < 40),
    rule("Low liquidity", reserve === null ? null : `$${liquidity}`, "< $25,000", reserve !== null && reserve < 25_000),
    rule("Brand-new pool", age === null ? null : formatAge(age), "< 24h", age !== null && age < day),
    rule("Buy/sell imbalance", ratio === null ? null : `buys ${buys} / sells ${sells}`, "Ratio ≥ 2.5 (24h)", ratio !== null && ratio >= 2.5),
  ];
  const triggered = rules.filter(row => row.status === "TRIGGERED").map(row => row.name);
  const scored = rules.filter(row => row.status !== "NO DATA").length;
  return { rules, triggered, scored, level: riskLevel(scored, triggered.length) };
}

export function formatAge(value: number | null) {
  if (value === null) return "—";
  const hours = Math.floor(value / 3_600_000);
  return hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : `${hours}h ${Math.floor(value / 60_000) % 60}m`;
}

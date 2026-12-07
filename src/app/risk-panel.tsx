"use client";

import { useEffect, useState } from "react";
import { formatAge, risk, stats, tokenAddress, type Mode, type Pool, type Scalar, type Token } from "@/lib/model";
import { Attribution, getData, Money, NumberValue } from "./display";

const decisions = ["Watch", "Pass", "Investigate"] as const;

export type Entry = {
  id: string;
  timestamp: string;
  poolName: string | null;
  poolAddress: string | null;
  tokenAddress: string | null;
  decision: typeof decisions[number];
  note: string;
  snapshot: Record<"price" | "liquidity" | "volume24h" | "change24h" | "fdv", Scalar>;
  riskLevel: string;
  triggeredRules: string[];
};

export function RiskPanel({ pool, now, mode, onClose, onSave }: {
  pool: Pool; now: number; mode: Mode; onClose: () => void; onSave: (entry: Entry) => boolean;
}) {
  const address = tokenAddress(pool);
  const [response, setResponse] = useState<{ info: Token | null; topPools: Pool[] }>();
  const [failed, setFailed] = useState(false);
  const [decision, setDecision] = useState<Entry["decision"]>("Watch");
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!address) return;
    const controller = new AbortController();
    getData<{ info: Token | null; topPools: Pool[] }>(`/api/token/${encodeURIComponent(address)}`, controller.signal)
      .then(setResponse)
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [address]);

  const loading = Boolean(address && !response && !failed);
  const token = response?.info ?? null;
  const info = token?.attributes;
  const result = risk(pool, token, now);
  const { price, liquidity, volume24h, change24h, fdv, txns, age } = stats(pool, now);
  const title = info?.name || pool.attributes?.name?.split(" / ")[0] || "—";
  const symbol = info?.symbol || pool.attributes?.name?.split(" / ")[0];
  return <section id="risk" className="card risk" aria-labelledby="risk-title">
    <div className="section-head">
      <div><p className="eyebrow">Token risk</p><h2 id="risk-title">{title} {symbol && symbol !== title && <span className="badge">{symbol}</span>}</h2>
        <code>{info?.address || address || "—"}</code><Attribution /></div>
      <button onClick={onClose}>Close</button>
    </div>
    <dl className="metrics">
      <div><dt>Price</dt><dd><Money value={price} price /></dd></div>
      <div><dt>Liquidity</dt><dd><Money value={liquidity} /></dd></div>
      <div><dt>24h volume</dt><dd><Money value={volume24h} /></dd></div>
      <div><dt>24h change</dt><dd><NumberValue value={change24h} suffix="%" /></dd></div>
      <div><dt>24h transactions</dt><dd><NumberValue value={txns} /></dd></div>
      <div><dt>Pool age</dt><dd>{formatAge(age)}</dd></div>
      <div><dt>FDV</dt><dd><Money value={fdv} /></dd></div>
    </dl>
    <h3>Risk rules</h3>
    <p className="risk-summary"><strong data-status={result.level}>{result.level}</strong> — {result.triggered.length} of {result.scored} scored rules triggered{result.triggered.length ? `: ${result.triggered.join(", ")}` : ""}{loading && " · Loading token data…"}</p>
    <div className="scroll"><table>
      <thead><tr><th>Rule</th><th>Actual</th><th>Threshold</th><th>Status</th></tr></thead>
      <tbody>{result.rules.map(row => <tr key={row.name}><th scope="row">{row.name}</th><td>{row.value ?? "—"}</td><td>{row.threshold}</td><td><span className="badge" data-status={row.status}>{row.status}</span></td></tr>)}</tbody>
    </table></div>
    <h3>Token info</h3>
    {info ? <>
      <dl className="metrics">
        <div><dt>GT Score</dt><dd><NumberValue value={info.gt_score} /></dd></div>
        <div><dt>Holders</dt><dd><NumberValue value={info.holders?.count} /></dd></div>
        <div><dt>Top 10 holder share</dt><dd><NumberValue value={info.holders?.distribution_percentage?.top_10} suffix="%" /></dd></div>
        <div><dt>Mint authority</dt><dd>{info.mint_authority || "—"}</dd></div>
        <div><dt>Freeze authority</dt><dd>{info.freeze_authority || "—"}</dd></div>
        <div><dt>Developer holding</dt><dd><NumberValue value={info.developer_holding_percentage} suffix="%" /></dd></div>
        <div><dt>Honeypot</dt><dd>{String(info.is_honeypot ?? "—")}</dd></div>
      </dl>
      <h4>GT Score breakdown</h4>
      {info.gt_score_details && Object.keys(info.gt_score_details).length ? <dl className="metrics">
        {Object.entries(info.gt_score_details).map(([key, value]) => <div key={key}><dt>{key}</dt><dd><NumberValue value={value} /></dd></div>)}
      </dl> : <p>No data</p>}
    </> : <p>{loading ? "Loading token info…" : failed ? "Token data could not be loaded." : mode === "demo" ? "Full token info is unavailable in the demo snapshot." : "No token info available."}</p>}
    <h3>Top pools</h3>
    {response?.topPools.length ? <div className="scroll"><table>
      <thead><tr><th>Pool</th><th>Liquidity</th><th>24h Volume</th></tr></thead>
      <tbody>{response.topPools.map(item => <tr key={item.id}><th scope="row">{item.attributes?.name || "—"}</th><td><Money value={item.attributes?.reserve_in_usd} /></td><td><Money value={item.attributes?.volume_usd?.h24} /></td></tr>)}</tbody>
    </table></div> : <p>{loading ? "Loading top pools…" : "No top pools available."}</p>}
    <h3>Record a decision</h3>
    <form className="decision" onSubmit={event => {
      event.preventDefault();
      const saved = onSave({
        id: crypto.randomUUID(), timestamp: new Date().toISOString(), poolName: pool.attributes?.name ?? null,
        poolAddress: pool.attributes?.address ?? null, tokenAddress: address, decision, note: note.trim(),
        snapshot: { price, liquidity, volume24h, change24h, fdv }, riskLevel: result.level, triggeredRules: result.triggered,
      });
      setFeedback(saved ? "Decision saved." : "Local storage is unavailable. Decision could not be saved.");
      if (saved) setNote("");
    }}>
      <div className="inline" role="group" aria-label="Decision">
        {decisions.map(choice => <button type="button" aria-pressed={choice === decision} key={choice} onClick={() => { setDecision(choice); setFeedback(""); }}>{choice}</button>)}
      </div>
      <label>Note<input value={note} onChange={event => { setNote(event.target.value); setFeedback(""); }} /></label>
      <button className="primary" disabled={loading}>Save</button>
    </form>
    {feedback && <p role="status">{feedback}</p>}
  </section>;
}

"use client";

import { useEffect, useState } from "react";
import { isEntry } from "@/lib/decisions";
import { day, formatAge, numeric, riskLabel, snapshotNote, snapshotTime, stats, type Mode, type ObservedPool } from "@/lib/model";
import { Attribution, getData, Money, NumberValue } from "./display";
import { RiskPanel } from "./risk-panel";
import { WalletPanel } from "./wallet";

const columns = [
  ["name", "Pool"], ["price", "Price"], ["change24h", "24h %"], ["liquidity", "Liquidity"],
  ["volume24h", "24h Volume"], ["txns", "24h Txns"], ["age", "Pool Age"], ["fdv", "FDV"],
] as const;
const filters = [
  ["liquidity", "Min liquidity (USD)"], ["volume24h", "Min 24h volume (USD)"], ["age", "Min pool age (days)"],
] as const;
const storageKey = "tailscope.decisions.v1";

function readLog() {
  const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
  return Array.isArray(value) ? value.filter(isEntry) : [];
}

export function Dashboard({ mode }: { mode: Mode }) {
  const [pools, setPools] = useState<ObservedPool[]>();
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [logError, setLogError] = useState("");
  const [selected, setSelected] = useState<ObservedPool>();
  const [now, setNow] = useState(snapshotTime);
  const [log, setLog] = useState<ReturnType<typeof readLog>>([]);
  const [minimum, setMinimum] = useState({ liquidity: "", volume24h: "", age: "" });
  const [sort, setSort] = useState<{ key: typeof columns[number][0]; direction: 1 | -1 }>({ key: "liquidity", direction: -1 });

  useEffect(() => {
    const controller = new AbortController();
    const timer = mode === "live" ? window.setInterval(() => setNow(Date.now()), 1000) : undefined;
    getData<{ pools: ObservedPool[]; errors: Record<string, string | null> }>("/api/pools", controller.signal).then(result => {
      setNow(mode === "demo" ? snapshotTime : Date.now());
      setPools(result.pools);
      setSourceErrors(Object.values(result.errors).filter(error => error !== null));
    }).catch(() => { if (!controller.signal.aborted) setError("Pool data could not be loaded."); });
    function updateLog() {
      try {
        setLog(readLog());
      } catch {
        setLogError("Local decision log could not be read.");
      }
    }
    updateLog();
    window.addEventListener("storage", updateLog);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("storage", updateLog);
    };
  }, [mode]);

  useEffect(() => {
    if (selected) document.getElementById("risk")?.scrollIntoView({ block: "start" });
  }, [selected]);

  function updateLog(update: (entries: ReturnType<typeof readLog>) => ReturnType<typeof readLog>) {
    try {
      const updated = update(readLog());
      localStorage.setItem(storageKey, JSON.stringify(updated));
      setLog(updated);
      setLogError("");
      return true;
    } catch {
      setLogError("Local decision log could not be updated.");
      return false;
    }
  }

  function exportLog() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(sortedLog, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "tailscope-decisions.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const sortedLog = [...log].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const rows = (pools ?? []).map(pool => ({ pool, ...stats(pool, now) })).filter(row =>
    filters.every(([key]) => {
      const threshold = numeric(minimum[key]);
      if (threshold === null) return true;
      const value = numeric(row[key]);
      return value !== null && value >= threshold * (key === "age" ? day : 1);
    })
  ).sort((a, b) => {
    const av = sort.key === "name" ? a.pool.attributes?.name ?? null : numeric(a[sort.key]);
    const bv = sort.key === "name" ? b.pool.attributes?.name ?? null : numeric(b[sort.key]);
    if (av === null) return bv === null ? 0 : 1;
    if (bv === null) return -1;
    return sort.direction * (typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv)));
  });

  return <>
    <header className="top"><div className="shell top-inner">
      <a className="brand" href="#screener"><span aria-hidden="true">◈</span> TailScope</a>
      <nav aria-label="Main"><a href="#screener">Screener</a><a href="#log">Decision log</a><a href="#wallet">Wallet</a></nav>
    </div></header>
    {mode === "demo" && <div className="banner">{snapshotNote}</div>}
    <main className="shell">
      <div className="intro"><p className="eyebrow">Solana onchain markets</p><h1>Long-tail pool screener</h1></div>
      <section id="screener" className="card" aria-labelledby="screener-title">
        <div className="section-head"><div><h2 id="screener-title">Pools</h2><Attribution /></div>
          {pools && <span className="count">{rows.length} of {pools.length} pools</span>}
        </div>
        <div className="filters">{filters.map(([key, title]) => <label key={key}>{title}
          <input type="number" min="0" step="any" value={minimum[key]} placeholder="Any" onChange={event => {
            const value = event.target.value;
            setMinimum(previous => ({ ...previous, [key]: value }));
          }} />
        </label>)}</div>
        {sourceErrors.map(message => <p role="status" key={message}>{message}</p>)}
        {error ? <p role="alert">{error}</p> : !pools ? <p role="status">Loading pools…</p> : <div className="scroll"><table className="screener">
          <thead><tr>{columns.map(([key, label]) => <th key={key} scope="col" aria-sort={sort.key === key ? sort.direction === 1 ? "ascending" : "descending" : undefined}>
            <button onClick={() => setSort({ key, direction: sort.key === key && sort.direction === 1 ? -1 : 1 })}>
              {label} <span aria-hidden="true">{sort.key === key ? sort.direction === 1 ? "↑" : "↓" : "↕"}</span>
            </button>
          </th>)}</tr></thead>
          <tbody>{rows.length === 0 && <tr><td colSpan={columns.length}>{sourceErrors.length === 2 ? "Pool data unavailable." : sourceErrors.length ? "No matching pools from the available source." : "No pools match these filters."}</td></tr>}
            {rows.map(row => {
              const { pool, price, change24h, liquidity, volume24h, txns, age, fdv } = row;
              const change = numeric(change24h);
              const active = selected?.id === pool.id;
              return <tr key={pool.id} className={active ? "active" : ""} onClick={() => setSelected(pool)}>
                <th scope="row"><button className="pool-name" aria-expanded={active} onClick={event => { event.stopPropagation(); setSelected(pool); }}>{pool.attributes?.name || "—"}</button>
                  <div className="badges"><span className="badge">{pool.relationships?.dex?.data?.id || "—"}</span><span className="badge source">{pool.source || "—"}</span></div></th>
                <td><Money value={price} price /></td>
                <td className={change === null || change === 0 ? "" : change > 0 ? "positive" : "negative"}>
                  {change !== null && change > 0 && "+"}<NumberValue value={change24h} suffix="%" />
                </td>
                <td><Money value={liquidity} /></td><td><Money value={volume24h} /></td>
                <td><NumberValue value={txns} /></td><td>{formatAge(age)}</td><td><Money value={fdv} /></td>
              </tr>;
            })}
          </tbody>
        </table></div>}
      </section>
      {selected && <RiskPanel key={selected.id} pool={selected} now={now} mode={mode}
        onClose={() => {
          setSelected(undefined);
          document.querySelector<HTMLButtonElement>(".screener .active .pool-name")?.focus();
        }}
        onSave={entry => updateLog(previous => [entry, ...previous])} />}
      <section id="log" className="card" aria-labelledby="log-title">
        <div className="section-head"><div><h2 id="log-title">Decision log</h2><Attribution /></div><button onClick={exportLog}>Export JSON</button></div>
        {logError && <p role="alert">{logError}</p>}
        {sortedLog.length ? <ul className="log">{sortedLog.map(entry => <li key={entry.id}>
          <div><strong>{entry.poolName || "—"}</strong> <span className="badge">{entry.decision}</span> <span className="badge" data-status={entry.riskLevel}>{entry.scored === undefined ? `${entry.riskLevel} · coverage unknown` : riskLabel(entry.riskLevel, entry.scored, entry.ruleStatuses.length)}</span>
            <time dateTime={entry.timestamp}>{new Date(entry.timestamp).toLocaleString()}</time>
            <p>{entry.mode ?? "Source unknown"} · {entry.observedAt ? `Pool observed ${new Date(entry.observedAt).toLocaleString()}` : "Observation time unknown"}</p>
            {entry.note && <p>{entry.note}</p>}
            {entry.triggeredRules.length > 0 && <p>{entry.triggeredRules.join(", ")}</p>}
          </div>
          <button aria-label={`Delete decision for ${entry.poolName ?? "pool"}`} onClick={() => updateLog(previous => previous.filter(item => item.id !== entry.id))}>Delete</button>
        </li>)}</ul> : <p>No decisions recorded.</p>}
      </section>
      <WalletPanel />
    </main>
    <footer className="shell"><span>TailScope</span><Attribution /></footer>
  </>;
}

"use client";

import { useState } from "react";
import type { Mode, Wallet } from "@/lib/model";
import { Attribution, getData, Money, NumberValue } from "./display";

type Phantom = {
  connect(): Promise<{ publicKey: { toString(): string } }>;
  disconnect(): Promise<void>;
};

function provider() {
  return (window as Window & { solana?: Phantom }).solana;
}

function statValue(key: string, value: unknown) {
  if (key.endsWith("_usd")) return <Money value={value} />;
  if (typeof value === "number") return <NumberValue value={value} />;
  if (typeof value === "string" || typeof value === "boolean") return String(value);
  return "—";
}

export function WalletPanel() {
  const [address, setAddress] = useState("");
  const [data, setData] = useState<{ mode: Mode; pnl: Wallet | null }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function connect() {
    const solana = provider();
    if (!solana) {
      setMessage("Phantom wallet not detected — install Phantom to connect.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const connected = (await solana.connect()).publicKey.toString();
      setAddress(connected);
      try {
        setData(await getData(`/api/wallet/${encodeURIComponent(connected)}/pnl`));
      } catch {
        setMessage("Wallet PnL could not be loaded.");
      }
    } catch {
      setMessage("Wallet connection was unsuccessful.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await provider()?.disconnect();
    } finally {
      setAddress("");
      setData(undefined);
      setMessage("");
      setBusy(false);
    }
  }

  const pnl = data?.pnl?.attributes;
  return <section className="card wallet" id="wallet" aria-labelledby="wallet-title">
    <div className="section-head">
      <div><h2 id="wallet-title">Wallet PnL</h2><Attribution /></div>
      {address
        ? <div className="inline"><code title={address}>{address.slice(0, 5)}…{address.slice(-5)}</code><button disabled={busy} onClick={() => void disconnect().catch(() => setMessage("Phantom could not confirm disconnect."))}>Disconnect</button></div>
        : <button disabled={busy} onClick={connect}>Connect Wallet</button>}
    </div>
    {message && <p role="status">{message}</p>}
    {busy && <p role="status">Working…</p>}
    {data?.mode === "demo" && <div className="sample"><strong>Demo data — sample wallet snapshot</strong>{pnl?.wallet_address && <code>{pnl.wallet_address}</code>}</div>}
    {data && (pnl ? <>
      <dl className="metrics">
        <div><dt>Realized PnL</dt><dd><Money value={pnl.total_realized_pnl_usd} /></dd></div>
        <div><dt>Unrealized PnL</dt><dd><Money value={pnl.total_unrealized_pnl_usd} /></dd></div>
        <div><dt>Total tokens</dt><dd><NumberValue value={pnl.total_tokens} /></dd></div>
      </dl>
      {pnl.token_stats?.length ? <div className="token-stats">
        {pnl.token_stats.map((row, index) => <dl className="metrics" key={index}>
          {Object.entries(row).map(([key, value]) => <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{statValue(key, value)}</dd></div>)}
        </dl>)}
      </div> : <p>{Array.isArray(pnl.token_stats) ? "No per-token activity." : "No per-token data."}</p>}
    </> : <p>No wallet PnL data.</p>)}
  </section>;
}

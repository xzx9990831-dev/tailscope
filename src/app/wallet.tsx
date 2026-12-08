"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Mode, Wallet } from "@/lib/model";
import { Attribution, getData, Money, NumberValue } from "./display";

type PublicKey = { toString(): string };
type WalletEvents = { accountChanged: (key: PublicKey | null) => void; disconnect: () => void };
type Phantom = {
  connect(): Promise<{ publicKey: PublicKey }>;
  on<Event extends keyof WalletEvents>(event: Event, listener: WalletEvents[Event]): void;
  removeListener<Event extends keyof WalletEvents>(event: Event, listener: WalletEvents[Event]): void;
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

  const currentAddress = useRef("");
  const request = useRef<AbortController | null>(null);
  const accountVersion = useRef(0);
  const subscription = useRef<{ provider: Phantom; remove: () => void } | null>(null);

  const loadAccount = useCallback((next: string) => {
    if (next === currentAddress.current) return;
    currentAddress.current = next;
    request.current?.abort();
    request.current = null;
    setAddress(next);
    setData(undefined);
    setMessage("");
    if (!next) return;
    const controller = new AbortController();
    request.current = controller;
    getData<{ mode: Mode; pnl: Wallet | null }>(`/api/wallet/${encodeURIComponent(next)}/pnl`, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setMessage("Wallet PnL could not be loaded."); });
  }, []);

  useEffect(() => () => {
    subscription.current?.remove();
    subscription.current = null;
    accountVersion.current++;
    request.current?.abort();
    currentAddress.current = "";
  }, []);

  async function connect() {
    const solana = provider();
    if (!solana) {
      setMessage("Phantom wallet not detected — install Phantom to connect.");
      return;
    }
    const version = ++accountVersion.current;
    subscription.current?.remove();
    setBusy(true);
    setMessage("");

    let connecting = true;
    let pendingAddress: string | undefined;
    let disconnectedDuringConnect = false;

    function updateAccount(address: string) {
      if (connecting) {
        pendingAddress = address;
        return;
      }
      accountVersion.current++;
      loadAccount(address);
    }
    function accountChanged(key: PublicKey | null) {
      updateAccount(key?.toString() ?? "");
    }
    function disconnected() {
      if (connecting) disconnectedDuringConnect = true;
      updateAccount("");
    }
    subscription.current = {
      provider: solana,
      remove() {
        solana.removeListener("accountChanged", accountChanged);
        solana.removeListener("disconnect", disconnected);
      },
    };
    try {
      solana.on("accountChanged", accountChanged);
      solana.on("disconnect", disconnected);
      const { publicKey } = await solana.connect();
      if (version === accountVersion.current) {
        const address = disconnectedDuringConnect ? "" : pendingAddress ?? publicKey.toString();
        connecting = false;
        loadAccount(address);
      }
    } catch {
      if (version === accountVersion.current) {
        subscription.current?.remove();
        subscription.current = null;
        setMessage("Wallet connection was unsuccessful.");
      }
    } finally {
      if (version === accountVersion.current) setBusy(false);
    }
  }

  async function disconnect() {
    const version = accountVersion.current;
    setBusy(true);
    try {
      await subscription.current?.provider.disconnect();
      if (version === accountVersion.current) loadAccount("");
    } catch {
      if (version === accountVersion.current) setMessage("Phantom could not confirm disconnect.");
    } finally {
      setBusy(false);
    }
  }

  const pnl = data?.pnl?.attributes;
  return <section className="card wallet" id="wallet" aria-labelledby="wallet-title">
    <div className="section-head">
      <div><h2 id="wallet-title">Wallet PnL</h2><Attribution /></div>
      {address
        ? <div className="inline"><code title={address}>{address.slice(0, 5)}…{address.slice(-5)}</code><button disabled={busy} onClick={disconnect}>Disconnect</button></div>
        : <button disabled={busy} onClick={connect}>Connect Wallet</button>}
    </div>
    {message && <p role="status">{message}</p>}
    {(busy || (address && !data && !message)) && <p role="status">Working…</p>}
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

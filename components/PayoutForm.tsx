"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { css } from "@/lib/css";

/** Where the seller's digital naira goes. Saving asks for a clear yes with the full address shown. */
export default function PayoutForm({ address }: { address: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(address ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: string | null) {
    const question = next
      ? `Send customers' payments to this address?\n\n${next}\n\nCheck every character. Money sent to a wrong address can't be recovered.`
      : "Stop taking online payments? Customers can still send order requests.";
    if (!window.confirm(question)) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/store/payout", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: next }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "We couldn't save that.");
    if (!next) setValue("");
    router.refresh();
  }

  const changed = value.trim() !== (address ?? "");
  return (
    <div style={css("display:flex;flex-direction:column;gap:10px")}>
      <label style={css("display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:500")}>
        Your wallet address on Celo
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" autoCapitalize="off" style={css("width:100%;font-family:var(--font-mono);font-size:14px;padding:12px 14px;border-radius:10px;border:1px solid #D5DBD6;background:#FFFFFF;color:#202723")} />
      </label>
      <div style={css("display:flex;gap:10px;flex-wrap:wrap")}>
        <button type="button" disabled={busy || !changed || !value.trim()} onClick={() => save(value.trim())} className="hv-green" style={{ ...css("background:#26734D;color:#FFFFFF;border:none;font-size:14px;font-weight:500;padding:11px 18px;border-radius:10px;cursor:pointer"), opacity: busy || !changed || !value.trim() ? 0.55 : 1 }}>{busy ? "Saving…" : address ? "Change address" : "Save and take payments"}</button>
        {address && <button type="button" disabled={busy} onClick={() => save(null)} style={css("background:#FFFFFF;border:1px solid #E8ECE8;color:#202723;font-size:14px;padding:11px 18px;border-radius:10px;cursor:pointer")}>Stop online payments</button>}
      </div>
      {error && <div role="alert" style={css("font-size:13px;padding:9px 12px;border-radius:10px;background:#FCEEEE;color:#8E2F2F")}>{error}</div>}
    </div>
  );
}

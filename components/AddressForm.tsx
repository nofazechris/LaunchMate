"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { css } from "@/lib/css";
import { ADDRESS_RE, toAddress } from "@/lib/setup";

/** The store's shareable link. `chosen` is false until the seller has confirmed it once. */
export default function AddressForm({ current, open, chosen = true }: { current: string; open: boolean; chosen?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(current);
  const [host, setHost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setHost(window.location.host), []);
  const next = value.replace(/-+$/, "");
  const changed = next !== current;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (changed && open && !window.confirm("Change your store address? Links you've already shared will stop working.")) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/store/address", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: next }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "We couldn't save that.");
    setValue(data.address);
    router.refresh();
  }

  const disabled = busy || !ADDRESS_RE.test(next) || (chosen && !changed);
  return (
    <form onSubmit={submit} style={css("display:flex;flex-direction:column;gap:10px")}>
      <label style={css("display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:500")}>
        Your store link
        <span style={css("display:flex;align-items:center;border:1px solid #D5DBD6;border-radius:10px;overflow:hidden;background:#FFFFFF")}>
          <span style={css("padding:12px 0 12px 12px;font-family:var(--font-mono);font-size:13px;color:#78817B;white-space:nowrap")}>{host}/s/</span>
          <input value={value} onChange={(e) => setValue(toAddress(e.target.value))} spellCheck={false} autoCapitalize="off" autoComplete="off" style={css("flex:1;min-width:80px;border:none;outline:none;font-family:var(--font-mono);font-size:13px;font-weight:600;padding:12px 12px 12px 0;color:#202723")} />
        </span>
      </label>
      <button type="submit" disabled={disabled} className="hv-green" style={{ ...css("align-self:flex-start;background:#26734D;color:#FFFFFF;border:none;font-size:14px;font-weight:500;padding:11px 18px;border-radius:10px;cursor:pointer"), opacity: disabled ? 0.55 : 1 }}>{busy ? "Saving…" : changed ? "Save this address" : chosen ? "Saved" : "Use this address"}</button>
      {error && <div role="alert" style={css("font-size:13px;padding:9px 12px;border-radius:10px;background:#FCEEEE;color:#8E2F2F")}>{error}</div>}
    </form>
  );
}

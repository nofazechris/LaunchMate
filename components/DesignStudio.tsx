"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { css } from "@/lib/css";
import type { Suggestion } from "@/lib/store/assistant";
import { ACCENTS, TEMPLATES, themeVars, type AccentId, type Finding, type StoreDesign, type TemplateId } from "@/lib/store/design";

interface Props { slug: string; saved: StoreDesign; featurable: { id: string; name: string }[]; findings: Finding[]; assistantOn: boolean }

const card = "background:#FFFFFF;border:1px solid #E8ECE8;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:14px";
const input = "width:100%;font-size:14px;padding:11px 13px;border-radius:10px;border:1px solid #D5DBD6;background:#FFFFFF;color:#202723;outline:none";
const label = "display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:500";
const hint = "font-weight:400;font-size:12px;color:#78817B";
const green = "background:#26734D;color:#FFFFFF;border:none;font-size:14px;font-weight:500;padding:11px 18px;border-radius:10px;cursor:pointer";
const plain = "background:#FFFFFF;border:1px solid #E8ECE8;color:#202723;font-size:14px;padding:11px 18px;border-radius:10px;cursor:pointer";

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "We couldn't save that. Please try again.");
  return data;
}

/** A tiny drawing of each template in the chosen colour. */
function Sketch({ template, accent }: { template: TemplateId; accent: AccentId }) {
  const bar = (w: string, h = 4, color = "var(--st-line)") => <span style={{ display: "block", width: w, height: h, borderRadius: 2, background: color }} />;
  const tile = (ratio: string) => <span style={{ display: "block", aspectRatio: ratio, borderRadius: "calc(var(--st-radius) / 3)", background: "var(--st-soft)", border: "1px solid var(--st-line)" }} />;
  return (
    <span aria-hidden style={{ ...css("display:flex;flex-direction:column;gap:6px;padding:8px;height:112px;border-radius:10px;background:var(--st-bg);overflow:hidden"), ...themeVars({ template, accent }) }}>
      <span style={{ display: "flex", justifyContent: template === "boutique" ? "center" : "space-between", padding: 4, borderRadius: 4, background: template === "market" ? "var(--st-accent)" : "transparent" }}>{bar("34%", 5, template === "market" ? "#FFFFFF" : "var(--st-text)")}</span>
      {template === "boutique" ? (
        <span style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, alignItems: "center" }}><span style={css("display:flex;flex-direction:column;gap:5px")}>{bar("90%", 7, "var(--st-text)")}{bar("60%")}{bar("44%", 9, "var(--st-accent)")}</span>{tile("4/5")}</span>
      ) : (
        <>
          {bar("56%", 7, "var(--st-text)")}
          <span style={{ display: "grid", gridTemplateColumns: `repeat(${template === "market" ? 4 : 3}, 1fr)`, gap: 5 }}>{Array.from({ length: template === "market" ? 8 : 3 }, (_, i) => <span key={i}>{tile("1")}</span>)}</span>
        </>
      )}
    </span>
  );
}

export default function DesignStudio({ slug, saved, featurable, findings, assistantOn }: Props) {
  const router = useRouter();
  const [d, setD] = useState<StoreDesign>(saved);
  const [stored, setStored] = useState<StoreDesign>(saved);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<"save" | "ask" | "apply" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idea, setIdea] = useState<Suggestion | null>(null);
  const [use, setUse] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const set = <K extends keyof StoreDesign>(k: K, v: StoreDesign[K]) => setD((x) => ({ ...x, [k]: v }));
  const changed = JSON.stringify(d) !== JSON.stringify(stored);

  const done = (design: StoreDesign) => { setD(design); setStored(design); setVersion((v) => v + 1); router.refresh(); };
  const run = async (what: NonNullable<typeof busy>, job: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try { await job(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(null); }
  };
  const save = () => run("save", async () => done((await send("/api/store/design", "PATCH", d)).design));
  const ask = () => run("ask", async () => {
    const { suggestion } = (await send("/api/store/assistant", "POST")) as { suggestion: Suggestion };
    setIdea(suggestion);
    setUse(Object.fromEntries(suggestion.descriptions.map((x) => [x.id, true])));
  });
  const apply = () => run("apply", async () => {
    if (!idea) return;
    for (const x of idea.descriptions) if (use[x.id]) await send(`/api/products/${x.id}`, "PATCH", { description: x.description });
    const { template, accent, headline, about, featuredProductId } = idea;
    done((await send("/api/store/design", "PATCH", { template, accent, headline, about, featuredProductId })).design);
    setIdea(null);
  });

  const toFix = findings.filter((f) => f.level === "fix").length;

  return (
    <div style={css("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
      <div style={css("flex:1 1 420px;min-width:0;display:flex;flex-direction:column;gap:16px")}>
        <div style={css(card)}>
          <div style={css("display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap")}>
            <span style={css("font-size:15px;font-weight:600")}>Before you share your link</span>
            <span style={{ fontSize: 12, padding: "3px 9px", borderRadius: 999, fontWeight: 500, background: toFix ? "#FBF3E6" : "#E9F4EE", color: toFix ? "#8A5E1C" : "#1F6B43" }}>{toFix ? `${toFix} to fix` : "Ready to share"}</span>
          </div>
          {findings.length === 0 && <span style={css("font-size:14px;color:#5E6862")}>Everything looks in order.</span>}
          {findings.map((f) => (
            <div key={f.title} style={css("display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 12px;border-radius:12px;background:#F8FAF8")}>
              <span style={css("display:flex;gap:10px;align-items:flex-start;flex:1;min-width:200px")}>
                <span aria-hidden style={{ width: 8, height: 8, borderRadius: "50%", marginTop: 6, flexShrink: 0, background: f.level === "fix" ? "#C58B34" : "#4285B5" }} />
                <span style={css("display:flex;flex-direction:column;gap:2px")}><span style={css("font-size:14px;font-weight:500")}>{f.title}</span><span style={css("font-size:13px;color:#5E6862;line-height:1.45")}>{f.detail}</span></span>
              </span>
              {f.href !== "/store/design" && <Link href={f.href} style={css("font-size:13px;color:#185C3B;font-weight:500;white-space:nowrap")}>{f.action} →</Link>}
            </div>
          ))}
          <button type="button" onClick={() => navigator.clipboard.writeText(`${window.location.origin}/s/${slug}`).then(() => setCopied(true))} style={{ ...css(plain), alignSelf: "flex-start" }}>{copied ? "Link copied" : "Copy store link"}</button>
        </div>

        <div style={css(card)}>
          <span style={css("font-size:15px;font-weight:600")}>Store assistant</span>
          {!assistantOn ? (
            <span style={css("font-size:14px;color:#5E6862;line-height:1.55")}>The writing assistant isn&apos;t switched on yet. The checks above work now.</span>
          ) : !idea ? (
            <>
              <span style={css("font-size:14px;color:#5E6862;line-height:1.55")}>An AI assistant reads your product names and details, then suggests a design, a headline and missing descriptions. Nothing changes until you say so.</span>
              <button type="button" disabled={!!busy} onClick={ask} className="hv-green" style={{ ...css(green), alignSelf: "flex-start", opacity: busy ? 0.6 : 1 }}>{busy === "ask" ? "Working on it…" : "Arrange my store"}</button>
            </>
          ) : (
            <div style={css("display:flex;flex-direction:column;gap:12px;font-size:14px;line-height:1.5")}>
              <span style={css("font-size:13px;color:#8A5E1C;background:#FBF3E6;border-radius:10px;padding:9px 12px")}>Written by AI. Read it and make sure every word is true before using it.</span>
              <span><b>Design:</b> {TEMPLATES[idea.template].name}, {ACCENTS[idea.accent].name.toLowerCase()}. {idea.reason}</span>
              <span><b>Headline:</b> {idea.headline}</span>
              <span><b>Introduction:</b> {idea.about}</span>
              {idea.featuredProductId && <span><b>Show first:</b> {featurable.find((p) => p.id === idea.featuredProductId)?.name}</span>}
              {idea.descriptions.map((x) => (
                <label key={x.id} style={css("display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:12px;background:#F8FAF8")}>
                  <input type="checkbox" checked={!!use[x.id]} onChange={(e) => setUse((u) => ({ ...u, [x.id]: e.target.checked }))} style={{ marginTop: 4 }} />
                  <span style={css("display:flex;flex-direction:column;gap:2px")}><b>{x.name}</b><span style={css("color:#5E6862")}>{x.description}</span></span>
                </label>
              ))}
              <div style={css("display:flex;gap:10px;flex-wrap:wrap")}>
                <button type="button" disabled={!!busy} onClick={apply} className="hv-green" style={css(green)}>{busy === "apply" ? "Applying…" : "Use these"}</button>
                <button type="button" disabled={!!busy} onClick={() => setIdea(null)} style={css(plain)}>Discard</button>
              </div>
            </div>
          )}
        </div>

        <div style={css(card)}>
          <span style={css("font-size:15px;font-weight:600")}>Look</span>
          <div role="radiogroup" aria-label="Template" style={css("display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px")}>
            {(Object.keys(TEMPLATES) as TemplateId[]).map((id) => (
              <button key={id} type="button" role="radio" aria-checked={d.template === id} onClick={() => set("template", id)} style={{ ...css("display:flex;flex-direction:column;gap:8px;text-align:left;padding:8px;border-radius:14px;background:#FFFFFF;cursor:pointer;border-width:2px;border-style:solid;color:#202723"), borderColor: d.template === id ? "#26734D" : "#E8ECE8" }}>
                <Sketch template={id} accent={d.accent} />
                <span style={css("font-size:14px;font-weight:600")}>{TEMPLATES[id].name}</span>
                <span style={css("font-size:12px;color:#78817B;line-height:1.4")}>{TEMPLATES[id].about}</span>
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Colour" style={css("display:flex;gap:10px;flex-wrap:wrap;align-items:center")}>
            <span style={css("font-size:13px;font-weight:500")}>Colour</span>
            {(Object.keys(ACCENTS) as AccentId[]).map((id) => (
              <button key={id} type="button" role="radio" aria-checked={d.accent === id} aria-label={ACCENTS[id].name} title={ACCENTS[id].name} onClick={() => set("accent", id)} style={{ width: 34, height: 34, borderRadius: "50%", background: ACCENTS[id].hex, border: "3px solid #FFFFFF", boxShadow: d.accent === id ? `0 0 0 2px ${ACCENTS[id].hex}` : "0 0 0 1px #E8ECE8", cursor: "pointer" }} />
            ))}
          </div>
        </div>

        <div style={css(card)}>
          <span style={css("font-size:15px;font-weight:600")}>Words and contact</span>
          <label style={css(label)}>Headline <span style={css(hint)}>Leave empty to use your store name</span><input value={d.headline} maxLength={80} onChange={(e) => set("headline", e.target.value)} className="fx-input" style={css(input)} /></label>
          <label style={css(label)}>Introduction <span style={css(hint)}>What you sell, in a sentence or two</span><textarea value={d.about} maxLength={400} rows={3} onChange={(e) => set("about", e.target.value)} className="fx-input" style={{ ...css(input), resize: "vertical" }} /></label>
          <label style={css(label)}>Notice at the top <span style={css(hint)}>Optional, for example your delivery days</span><input value={d.announcement} maxLength={120} onChange={(e) => set("announcement", e.target.value)} className="fx-input" style={css(input)} /></label>
          <label style={css(label)}>WhatsApp number <span style={css(hint)}>Shown to customers as a chat button</span><input value={d.whatsapp} inputMode="tel" placeholder="0803 123 4567" onChange={(e) => set("whatsapp", e.target.value)} className="fx-input" style={css(input)} /></label>
          <label style={css(label)}>Instagram name<input value={d.instagram} placeholder="@yourshop" autoCapitalize="off" onChange={(e) => set("instagram", e.target.value)} className="fx-input" style={css(input)} /></label>
          <label style={css(label)}>Show this product first<select value={d.featuredProductId ?? ""} onChange={(e) => set("featuredProductId", e.target.value || null)} style={css(input)}><option value="">Newest first</option>{featurable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        </div>

        {error && <div role="alert" style={css("font-size:13px;padding:10px 12px;border-radius:10px;background:#FCEEEE;color:#8E2F2F")}>{error}</div>}
        {changed && (
          <button type="button" disabled={!!busy} onClick={save} className="hv-green" style={{ ...css(green), position: "sticky", bottom: 76, opacity: busy ? 0.55 : 1, boxShadow: "0 10px 24px rgba(32,39,35,.18)" }}>{busy === "save" ? "Saving…" : "Save design"}</button>
        )}
      </div>

      <div style={css("flex:0 1 390px;min-width:min(100%,300px);display:flex;flex-direction:column;gap:10px;position:sticky;top:16px")}>
        <div style={css("display:flex;justify-content:space-between;align-items:center;font-size:13px")}>
          <span style={css("color:#78817B")}>{changed ? "Save to update the preview" : "How customers see it on a phone"}</span>
          <a href={`/s/${slug}`} target="_blank" rel="noopener noreferrer" style={css("color:#185C3B;font-weight:500")}>Open ↗</a>
        </div>
        <iframe key={version} title="Store preview" src={`/s/${slug}`} style={css("width:100%;height:640px;border:1px solid #D5DBD6;border-radius:26px;background:#FFFFFF")} />
      </div>
    </div>
  );
}

import Link from "next/link";
import AddressForm from "@/components/AddressForm";
import PayoutForm from "@/components/PayoutForm";
import StoreToggle from "@/components/StoreToggle";
import WalletHelp from "@/components/WalletHelp";
import { css } from "@/lib/css";
import { requireSession } from "@/lib/session";
import type { Step } from "@/lib/setup";
import { getBusinessForUser } from "@/server/business";
import { getSetup } from "@/server/setup";

export const metadata = { title: "Set up your store · Launchmate" };

const card = "background:#FFFFFF;border:1px solid #E8ECE8;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:14px";
const green = "align-self:flex-start;background:#26734D;color:#FFFFFF;font-size:14px;font-weight:500;padding:11px 18px;border-radius:10px";
const quiet = "font-size:14px;color:#185C3B;font-weight:500";

export default async function Page() {
  const { user } = await requireSession();
  const business = (await getBusinessForUser(user.id))!;
  const { steps, complete, published } = await getSetup(business);
  const done = steps.filter((s) => s.done).length;
  const open = business.status === "live";
  const link = `/s/${business.slug}`;

  const controls = (s: Step) => {
    if (s.id === "products") return (
      <div style={css("display:flex;gap:14px;flex-wrap:wrap;align-items:center")}>
        {!s.done && <Link href="/products/new" className="hv-green" style={css(green)}>Add a product</Link>}
        <Link href="/products" style={css(quiet)}>{s.done ? `Your products (${published} published)` : "See your products"}</Link>
      </div>
    );
    if (s.id === "address") return <AddressForm current={business.slug} open={open} chosen={s.done} />;
    if (s.id === "open") return (
      <div style={css("display:flex;flex-direction:column;gap:12px")}>
        {!s.done && <StoreToggle open={false} canOpen={published > 0} />}
        <div style={css("display:flex;gap:14px;flex-wrap:wrap")}>
          <Link href={link} target="_blank" style={css(quiet)}>{s.done ? "View my store ↗" : "Preview my store ↗"}</Link>
          <Link href="/store/design" style={css(quiet)}>Change the design (optional)</Link>
        </div>
      </div>
    );
    return (
      <div style={css("display:flex;flex-direction:column;gap:12px")}>
        <PayoutForm address={business.payoutAddress} />
        {!business.payoutAddress && <WalletHelp />}
      </div>
    );
  };

  return (
    <div style={css("padding:28px;display:flex;flex-direction:column;gap:14px;max-width:760px;width:100%;animation:lmIn .35s ease-out")}>
      <div style={css("display:flex;flex-direction:column;gap:8px")}>
        <h1 style={css("margin:0;font-size:26px;letter-spacing:-.02em;font-weight:600")}>{complete ? "Your store is set up" : "Set up your store"}</h1>
        <span style={css("font-size:14px;color:#5E6862;line-height:1.5")}>{complete ? "Share your link and start selling." : "Finish these steps in order. The rest of your dashboard opens when they're all done."}</span>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Setup progress" style={css("height:8px;border-radius:999px;background:#E8ECE8;overflow:hidden")}>
          <div style={{ width: `${(done / steps.length) * 100}%`, height: "100%", background: "#26734D", transition: "width .4s" }} />
        </div>
        <span style={css("font-size:12px;color:#78817B")}>{done} of {steps.length} done</span>
      </div>

      {complete && (
        <div style={{ ...css(card), background: "#F6FAF7", borderColor: "#CFE3D6" }}>
          <span style={css("font-size:15px;font-weight:600")}>{open ? "Customers can visit your store now" : "Your store is closed right now"}</span>
          <Link href={link} target="_blank" style={css("font-family:var(--font-mono);font-size:14px;color:#202723;word-break:break-all")}>{link} ↗</Link>
          <Link href="/overview" className="hv-green" style={css(green)}>Go to my dashboard</Link>
        </div>
      )}

      {steps.map((s, i) => (
        <section key={s.id} aria-label={s.title} style={{ ...css(card), opacity: s.locked && !complete ? 0.6 : 1 }}>
          <div style={css("display:flex;gap:14px;align-items:flex-start")}>
            <span aria-label={s.done ? "Done" : s.locked ? "Locked" : "To do"} style={{ width: 28, height: 28, borderRadius: "50%", flexShrink: 0, display: "grid", placeItems: "center", fontSize: 13, fontWeight: 600, color: s.done ? "#FFFFFF" : "#4C5550", background: s.done ? "#26734D" : "#FFFFFF", border: `2px solid ${s.done ? "#26734D" : s.locked ? "#D5DBD6" : "#26734D"}` }}>{s.done ? "✓" : i + 1}</span>
            <span style={css("display:flex;flex-direction:column;gap:3px")}>
              <span style={css("font-size:16px;font-weight:600")}>{s.title}</span>
              <span style={css("font-size:13px;color:#5E6862;line-height:1.5")}>{s.locked && !complete ? "Finish the step before this one first." : s.note}</span>
            </span>
          </div>
          {(!s.locked || complete) && controls(s)}
        </section>
      ))}
    </div>
  );
}

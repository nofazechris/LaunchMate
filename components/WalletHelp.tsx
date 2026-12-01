import { css } from "@/lib/css";
import { CNGN } from "@/lib/pay/naira";

/** For a seller who has never had a wallet. The wallet is theirs: Launchmate never creates or holds it. */
export default function WalletHelp() {
  const steps: [string, React.ReactNode][] = [
    ["Get a wallet app", <>On your phone, install <b>MetaMask</b> from your app store. Check the maker&apos;s name before installing, because copies exist.</>],
    ["Create your wallet", <>The app shows you secret recovery words. Write them on paper and keep them safe. <b>Never send them to anyone. Launchmate will never ask for them.</b> If you lose them, nobody can recover your money.</>],
    ["Add Celo", <>In the app&apos;s list of networks, add <b>Celo</b>.</>],
    ["Show digital naira", <>Add a token using this address so you can see your cNGN: <span style={css("font-family:var(--font-mono);font-size:12px;word-break:break-all")}>{CNGN}</span></>],
    ["Paste your address here", <>Copy your wallet&apos;s address (it starts with 0x) and paste it in the box above.</>],
  ];
  return (
    <details style={css("border:1px solid #E8ECE8;border-radius:12px;padding:12px 14px;background:#F8FAF8")}>
      <summary style={css("cursor:pointer;font-size:14px;font-weight:500;color:#185C3B")}>I don&apos;t have a wallet yet</summary>
      <ol style={css("margin:12px 0 0;padding-left:20px;display:flex;flex-direction:column;gap:10px;font-size:13px;line-height:1.55;color:#4C5550")}>
        {steps.map(([t, d]) => <li key={t}><b>{t}.</b> {d}</li>)}
      </ol>
      <p style={css("margin:12px 0 0;font-size:12px;color:#78817B;line-height:1.5")}>A wallet holds digital naira, not money in your bank. Turning it into bank naira is a separate step that Launchmate doesn&apos;t do yet.</p>
    </details>
  );
}

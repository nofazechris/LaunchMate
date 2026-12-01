import { css } from "@/lib/css";

/** A product's photo, or a tidy tile with its first letter so a missing photo never looks broken. */
export default function ProductPhoto({ slug, photoId, name, ratio = "1", soldOut = false, radius = "var(--st-radius)" }: { slug: string; photoId?: string; name: string; ratio?: string; soldOut?: boolean; radius?: string }) {
  return (
    <div style={{ ...css("position:relative;width:100%;overflow:hidden;background:var(--st-soft);display:grid;place-items:center"), aspectRatio: ratio, borderRadius: radius }}>
      {photoId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/s/${slug}/images/${photoId}`} alt={name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", opacity: soldOut ? 0.55 : 1 }} />
      ) : (
        <span aria-hidden style={css("font-family:var(--st-head);font-size:clamp(36px,6vw,64px);color:var(--st-accent);opacity:.55")}>{name.trim().charAt(0).toUpperCase()}</span>
      )}
      {soldOut && <span style={css("position:absolute;left:10px;top:10px;font-size:12px;padding:4px 10px;border-radius:999px;background:#FFFFFF;color:#5E6862;font-weight:500")}>Sold out</span>}
    </div>
  );
}

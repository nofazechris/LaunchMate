import "server-only";
import { createLimiter } from "@/lib/rate-limit";
import { HttpError } from "@/server/authz";

export type PayCtx = { params: Promise<{ slug: string; code: string }> };

/** Per visitor and order, per server process: blunts abuse of public routes that call Celo or Textile. */
export function payLimit(max: number) {
  const limiter = createLimiter({ windowMs: 10 * 60_000, max });
  return (req: Request, code: string) => {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    if (!limiter.check(`${code}:${ip}`).ok) throw new HttpError(429, "Too many tries in a short time. Please wait a few minutes.");
  };
}

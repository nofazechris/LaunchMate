import { z } from "zod";
import { getAddress, isAddress, type Hex } from "viem";
import { errorResponse, HttpError } from "@/server/authz";
import { loadOrder, quoteConversion, startPayment } from "@/server/payments";
import { payLimit, type PayCtx } from "@/server/payment-http";
import { isOpen } from "@/server/storefront";

const limit = payLimit(15);
const schema = z.object({
  taker: z.string().refine((a) => isAddress(a, { strict: false }), "Bad wallet address"),
  proof: z.object({
    nonce: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
    issuedAt: z.number().int().positive(),
    signature: z.string().regex(/^0x[0-9a-fA-F]{2,2000}$/),
  }).optional(),
});

/** A live Textile FX price for paying this order in dollars. The amount comes from the order, never the browser. */
export async function POST(req: Request, { params }: PayCtx) {
  try {
    const { slug, code } = await params;
    limit(req, code);
    const { store, order } = await loadOrder(slug, code);
    if (!isOpen(store)) throw new HttpError(409, "This store isn't taking payments right now.");
    const body = schema.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new HttpError(400, "Please reconnect your wallet and try again.");
    const payment = await startPayment(store, order);
    const proof = body.data.proof && { nonce: body.data.proof.nonce as Hex, issuedAt: body.data.proof.issuedAt, signature: body.data.proof.signature as Hex };
    return Response.json(await quoteConversion(payment, getAddress(body.data.taker.toLowerCase()), proof));
  } catch (e) { return errorResponse(e); }
}

import { z } from "zod";
import type { Hex } from "viem";
import { errorResponse, HttpError } from "@/server/authz";
import { confirmConversion, getPayment, loadOrder } from "@/server/payments";
import { payLimit, type PayCtx } from "@/server/payment-http";

const limit = payLimit(150);
const schema = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

/** Records a dollar-to-naira conversion once Celo shows it. This never marks the order paid. */
export async function POST(req: Request, { params }: PayCtx) {
  try {
    const { slug, code } = await params;
    limit(req, code);
    const { order } = await loadOrder(slug, code);
    const body = schema.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new HttpError(400, "That isn't a transaction hash.");
    const payment = await getPayment(order.id);
    if (!payment) throw new HttpError(409, "Start the payment first.");
    return Response.json(await confirmConversion(payment, body.data.txHash as Hex));
  } catch (e) { return errorResponse(e); }
}

import { errorResponse, HttpError } from "@/server/authz";
import { findPayment, getPayment, loadOrder, publicPayment, startPayment } from "@/server/payments";
import { payLimit, type PayCtx } from "@/server/payment-http";
import { isOpen } from "@/server/storefront";

const startLimit = payLimit(30);
const statusLimit = payLimit(120);

/** Start (or resume) paying an order: says how much, to whom, and with which reference. */
export async function POST(req: Request, { params }: PayCtx) {
  try {
    const { slug, code } = await params;
    startLimit(req, code);
    const { store, order } = await loadOrder(slug, code);
    if (!isOpen(store)) throw new HttpError(409, "This store isn't taking payments right now.");
    return Response.json(publicPayment(await startPayment(store, order)));
  } catch (e) { return errorResponse(e); }
}

/** Where the payment stands. Also looks on Celo for a payment the browser never reported. */
export async function GET(req: Request, { params }: PayCtx) {
  try {
    const { slug, code } = await params;
    statusLimit(req, code);
    const { order } = await loadOrder(slug, code);
    const p = await getPayment(order.id);
    if (!p) return Response.json({ status: "none" });
    return Response.json(publicPayment(await findPayment(p)));
  } catch (e) { return errorResponse(e); }
}

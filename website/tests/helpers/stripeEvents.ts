import { NextRequest } from "next/server";
import Stripe from "stripe";

export const WEBHOOK_SECRET = "whsec_test_secret_for_unit_tests";

let n = 0;
export function eventId(): string {
  return `evt_test_${process.pid}_${Date.now()}_${++n}`;
}

export function paymentIntentEvent(opts: {
  id?: string;
  piId: string;
  amount: number;
  currency?: string;
  metadata?: Record<string, string>;
  type?: string;
  created?: number;
}) {
  return {
    id: opts.id ?? eventId(),
    object: "event",
    api_version: "2025-01-01",
    created: opts.created ?? Math.floor(Date.now() / 1000),
    type: opts.type ?? "payment_intent.succeeded",
    data: {
      object: {
        id: opts.piId,
        object: "payment_intent",
        amount: opts.amount,
        currency: opts.currency ?? "pln",
        created: opts.created ?? Math.floor(Date.now() / 1000),
        metadata: opts.metadata ?? {},
        status: "succeeded",
      },
    },
  };
}

export function signedRequest(
  event: unknown,
  opts: { secret?: string; timestamp?: number; body?: string; signature?: string | null } = {},
): NextRequest {
  const payload = opts.body ?? JSON.stringify(event);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.signature !== null) {
    headers["stripe-signature"] =
      opts.signature ??
      Stripe.webhooks.generateTestHeaderString({
        payload,
        secret: opts.secret ?? WEBHOOK_SECRET,
        timestamp: opts.timestamp,
      });
  }
  return new NextRequest("http://localhost/api/webhooks/stripe", { method: "POST", body: payload, headers });
}

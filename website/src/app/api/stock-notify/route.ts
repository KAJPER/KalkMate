import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { isNotifyProduct, productStock, subscribeBackInStock } from "@/lib/backInStock";
import { normalizeEmail } from "@/lib/mailing/core";

// POST /api/stock-notify — "Powiadom mnie, gdy bedzie dostepny".
// Body: { email, productKey, locale, website? (honeypot — ma byc puste) }
// Zapis = zgoda na JEDEN mail serwisowy o dostepnosci (nie marketing).
// Odpowiedz nie zdradza, czy adres juz byl zapisany.
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (!rateLimit(`stock-notify:ip:${ip}`, 5, 10 * 60_000).ok) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }
  // Honeypot: bot wypelnil ukryte pole — udajemy sukces, nic nie zapisujemy.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return NextResponse.json({ ok: true });
  }
  const email = normalizeEmail(typeof body.email === "string" ? body.email.slice(0, 300) : "");
  if (!email || email.length > 254) {
    return NextResponse.json({ ok: false, error: "invalid_email" }, { status: 400 });
  }
  if (!isNotifyProduct(body.productKey)) {
    return NextResponse.json({ ok: false, error: "invalid_product" }, { status: 400 });
  }
  if (!rateLimit(`stock-notify:email:${email}`, 3, 24 * 3600_000).ok) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }
  try {
    // Produkt dostepny — nie ma na co czekac (front i tak pokazuje wtedy "Zamow").
    const stock = await productStock(body.productKey);
    if (stock !== null && stock > 0) {
      return NextResponse.json({ ok: false, error: "available" }, { status: 409 });
    }
    const r = await subscribeBackInStock({
      email,
      productKey: body.productKey,
      locale: typeof body.locale === "string" ? body.locale : "en",
    });
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[stock-notify POST]", e);
    return NextResponse.json({ ok: false, error: "server" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { ensureOrderPersonalizationColumns, parseOrderUnitsRow } from "@/lib/orderPersonalization";
import { ORDER_VIEWS as VIEWS, orderViewCounts } from "@/lib/adminOrderViews";
import { ensureOrderReadyColumn, parseReadyToShip } from "@/lib/orderReadyToShip";

const PAYMENT_STATUS: Record<string, string> = {
  pending: "requires_payment_method",
  paid: "succeeded",
  cancelled: "canceled",
  refunded: "refunded",
};

// Szukanie po WSZYSTKICH zamowieniach (wczesniej filtr dzialal tylko na 50
// wczytanych): numer KM-..., nazwisko, e-mail, telefon (tez bez spacji),
// numer przesylki, id. SQLite LIKE = bez rozrozniania wielkosci liter (ASCII).
async function searchWhere(q: string): Promise<Prisma.OrderWhereInput> {
  const t = q.trim();
  if (!t) return {};
  // Telefon: porownanie samych cyfr ("600111222" znajduje "+48 600 111 222").
  const digits = t.replace(/[\s+()-]/g, "");
  let phoneIds: string[] = [];
  if (digits.length >= 5 && /^\d+$/.test(digits)) {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Order"
      WHERE REPLACE(REPLACE(REPLACE(REPLACE(REPLACE("customerPhone", ' ', ''), '-', ''), '+', ''), '(', ''), ')', '')
            LIKE ${"%" + digits.slice(-9) + "%"}`;
    phoneIds = rows.map((r) => r.id);
  }
  return {
    OR: [
      { orderNumber: { contains: t } },
      { customerName: { contains: t } },
      { customerEmail: { contains: t } },
      { customerPhone: { contains: t } },
      ...(phoneIds.length ? [{ id: { in: phoneIds } }] : []),
      { trackingNumber: { contains: t } },
      { id: t },
    ],
  };
}

// Sortowanie "od najstarszego" z COALESCE(paidAt, createdAt) — Prisma orderBy
// nie umie COALESCE, a nulls:"first/last" dawaloby zla kolejnosc starych
// zamowien bez paidAt. Najpierw lekkie (id + 2 daty) dla calego widoku, sort
// w JS, potem pelne wiersze tylko dla strony. Kolejka "do wyslania" jest mala.
async function findOldestFirst(where: Prisma.OrderWhereInput, skip: number, take: number) {
  const keys = await prisma.order.findMany({ where, select: { id: true, paidAt: true, createdAt: true } });
  const t = (k: { paidAt: Date | null; createdAt: Date }) => (k.paidAt ?? k.createdAt).getTime();
  keys.sort((a, b) => t(a) - t(b) || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const ids = keys.slice(skip, skip + take).map((k) => k.id);
  if (!ids.length) return [];
  const full = await prisma.order.findMany({ where: { id: { in: ids } } });
  const pos = new Map(ids.map((id, i) => [id, i]));
  return full.sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
}

export async function GET(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const searchParams = request.nextUrl.searchParams;
  const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
  const offset = Math.max(0, parseInt(searchParams.get("offset") || "0") || 0);
  const view = VIEWS[searchParams.get("view") || "all"] ? searchParams.get("view") || "all" : "all";
  const search = await searchWhere(searchParams.get("q") || "");
  // ?ids=a,b,c — konkretne zamowienia (lista kompletacji z zaznaczonych).
  const idsParam = (searchParams.get("ids") || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 200);
  // ?sort=oldest — kolejka realizacji (aplikacja admina, zakladka "Realizacja"):
  // od NAJDAWNIEJ oplaconego (paidAt rosnaco, brak paidAt -> createdAt).
  const oldest = searchParams.get("sort") === "oldest";

  try {
    const where: Prisma.OrderWhereInput = idsParam.length ? { id: { in: idsParam } } : { AND: [VIEWS[view], search] };
    const counts = await orderViewCounts(search);
    const rows = oldest
      ? await findOldestFirst(where, offset, limit + 1)
      : await prisma.order.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: offset,
          take: limit + 1,
        });

    const has_more = rows.length > limit;
    const page = rows.slice(0, limit);

    // Personalizacja (kod AI wgrywany do sztuki + imie na etykiete) — kolumny
    // poza Prisma schema, patrz lib/orderPersonalization.ts. Potrzebne tutaj
    // zeby realizujący zamówienie widział co wgrać/wydrukować przed wysyłką.
    await ensureOrderPersonalizationColumns();
    // Cicha flaga „Zrobione — zostało wysłać" (lib/orderReadyToShip.ts) — czytana
    // z tego samego SELECT * ponizej.
    await ensureOrderReadyColumn();
    const readyMap = new Map<string, number | null>();
    const persMap = new Map<string, {
      code: string | null;
      name: string | null;
      quantity: number;
      units: { code: string; name: string }[];
    }>();
    if (page.length) {
      const placeholders = page.map(() => "?").join(",");
      // SELECT * — kolumny "quantity"/"personalizationJson" (wiele sztuk) moga
      // jeszcze nie istniec w starej bazie; parseOrderUnitsRow obsluguje ich brak.
      const persRows = await prisma.$queryRawUnsafe<
        ({ id: string; personalizedCode: string | null; personalizedName: string | null } & Record<string, unknown>)[]
      >(
        `SELECT * FROM "Order" WHERE id IN (${placeholders})`,
        ...page.map((o) => o.id)
      );
      for (const r of persRows) {
        readyMap.set(r.id, parseReadyToShip(r.readyToShipAt));
        let parsed: { quantity: number; units: { code: string; name: string }[] } = { quantity: 1, units: [] };
        try { parsed = parseOrderUnitsRow(r); } catch { /* uszkodzony JSON — zostaje para pol */ }
        persMap.set(r.id, {
          code: r.personalizedCode,
          name: r.personalizedName,
          quantity: Math.max(1, Math.floor(Number(parsed.quantity) || 1)),
          units: parsed.units?.length
            ? parsed.units
            : r.personalizedCode || r.personalizedName
              ? [{ code: r.personalizedCode || "", name: r.personalizedName || "" }]
              : [],
        });
      }
    }

    const orders = page.map((o) => ({
      id: o.id,
      order_number: o.orderNumber,
      amount: o.amount,
      currency: o.currency,
      status: PAYMENT_STATUS[o.status] || o.status,
      created: Math.floor(o.createdAt.getTime() / 1000),
      paid_at: o.paidAt ? Math.floor(o.paidAt.getTime() / 1000) : null,
      // unix s albo null — „Zrobione — zostało wysłać" (bez maila, bez zmiany statusu).
      ready_to_ship_at: readyMap.get(o.id) ?? null,
      admin_notes: o.adminNotes || "",
      customer_name: o.customerName || "",
      customer_email: o.customerEmail || "",
      customer_phone: o.customerPhone || "",
      pickup_point: o.pickupPoint || "",
      pickup_point_address: o.pickupPointAddress || "",
      customer_country: o.customerCountry || "PL",
      customer_address: [o.customerAddressStreet, o.customerAddressPostcode, o.customerAddressCity].filter(Boolean).join(", "),
      has_shipment: o.furgonetkaStatus === "basecourier" && !!o.furgonetkaPackageId,
      furgonetka_status: o.furgonetkaStatus || "",
      // Nadanie w toku / niepewne (timeout API kuriera) — masowe nadanie musi to pominac.
      shipment_uncertain: o.furgonetkaStatus === "basecourier_pending",
      product: "KalkMate v3.0",
      fulfillment_status: o.fulfillmentStatus || "unfulfilled",
      shipped_at: o.shippedAt ? o.shippedAt.toISOString() : null,
      tracking_number: o.trackingNumber || "",
      payment_provider: o.paymentProvider,
      personalized_code: persMap.get(o.id)?.code || null,
      personalized_name: persMap.get(o.id)?.name || null,
      quantity: persMap.get(o.id)?.quantity ?? 1,
      personalizations: persMap.get(o.id)?.units ?? [],
    }));

    return NextResponse.json({
      orders,
      counts,
      has_more,
      next_offset: offset + limit,
    });
  } catch (error) {
    console.error("Error fetching orders:", error);
    return NextResponse.json(
      { error: "Failed to fetch orders" },
      { status: 500 }
    );
  }
}

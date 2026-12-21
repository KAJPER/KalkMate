// POST /api/mobile/auth/resend-verification — { email }. Nowy link potwierdzajacy
// adres (jak na www — ten sam handler, neutralna odpowiedz).
import type { NextRequest } from "next/server";
import { POST as webHandler } from "@/app/api/auth/resend-verification/route";

export async function POST(req: NextRequest) {
  return webHandler(req);
}

// POST /api/mobile/auth/register — rejestracja jak na www (ten sam handler:
// limity, neutralna odpowiedz, mail z linkiem potwierdzajacym). Body:
// { email, password, name?, marketingConsent? }. Po potwierdzeniu adresu
// aplikacja loguje przez /api/mobile/auth/login.
import type { NextRequest } from "next/server";
import { POST as webHandler } from "@/app/api/auth/register/route";

export async function POST(req: NextRequest) {
  return webHandler(req);
}

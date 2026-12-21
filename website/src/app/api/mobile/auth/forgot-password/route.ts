// POST /api/mobile/auth/forgot-password — { email }. Link resetu hasla mailem
// (strona www /auth/reset-password), jak na www — ten sam handler.
import type { NextRequest } from "next/server";
import { POST as webHandler } from "@/app/api/auth/forgot-password/route";

export async function POST(req: NextRequest) {
  return webHandler(req);
}

import { NextRequest } from "next/server";
import { authenticateMobile, revokeMobileSession } from "@/lib/mobileSession";
import { mjson } from "@/lib/mobileApi";

// POST /api/mobile/auth/logout — konczy sesje aplikacji (Bearer i/lub { refreshToken }).
// Zawsze 200 — wylogowanie ma sie udac takze z wygaslym tokenem.
export async function POST(req: NextRequest) {
  try {
    const user = await authenticateMobile(req).catch(() => null);
    const body = await req.json().catch(() => null);
    await revokeMobileSession({ sessionId: user?.sessionId, refreshToken: body?.refreshToken });
  } catch (e) {
    console.error("[mobile/auth/logout]", e);
  }
  return mjson({ ok: true });
}

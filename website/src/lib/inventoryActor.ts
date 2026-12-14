import type { NextRequest } from "next/server";
import { getAdminIdentity } from "@/lib/admin-auth";

/** Kto wykonal akcje: "owner" albo id moderatora. */
export async function adminActor(req: NextRequest): Promise<string> {
  try {
    const identity = await getAdminIdentity(req);
    return identity?.moderator?.id ?? "owner";
  } catch {
    return "owner";
  }
}

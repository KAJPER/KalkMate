// Powiazanie zewnetrznego logowania z aplikacji (Apple, Google) z kontem KalkMate.
// Wspolne reguly — te same co logowanie Google na www (callback signIn w lib/auth.ts):
//   1. najpierw Account(provider, sub) — identyfikator dostawcy, nie e-mail,
//   2. potem e-mail, TYLKO gdy dostawca go potwierdzil (sprawdza wywolujacy: `email`
//      wolno podac dopiero po sprawdzeniu email_verified),
//   3. istniejace konto z niepotwierdzonym adresem: haslo mogl ustawic ktos obcy
//      (rejestracja na cudzy adres), wiec je kasujemy ZANIM oznaczymy adres jako
//      potwierdzony, i wylogowujemy stare sesje,
//   4. nowe konto: e-mail potwierdzony, saldo startowe, zamowienia zlozone bez konta.

import { randomUUID } from "crypto"
import { prisma } from "./db"
import { SIGNUP_TOKENS } from "./tokenGrants"
import { linkGuestOrders } from "./guestOrders"

export type OAuthProvider = "apple" | "google"

/** Konto juz powiazane z tym identyfikatorem dostawcy albo null. */
export async function findOAuthUser(provider: OAuthProvider, sub: string): Promise<string | null> {
  const linked = await prisma.account.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId: sub } },
    select: { userId: true },
  })
  return linked?.userId ?? null
}

/** Znajduje lub zaklada konto po e-mailu POTWIERDZONYM przez dostawce i zapisuje powiazanie. */
export async function linkOAuthUser(input: {
  provider: OAuthProvider
  sub: string
  /** Malymi literami, potwierdzony przez dostawce. */
  verifiedEmail: string
  name?: string | null
  image?: string | null
}): Promise<{ userId: string; created: boolean }> {
  const { provider, sub, verifiedEmail: email } = input
  let created = false
  let user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, password: true, emailVerified: true } })
  if (!user) {
    const u = await prisma.user.create({
      data: { email, name: input.name ?? null, ...(input.image ? { image: input.image } : {}), emailVerified: new Date() },
    })
    try {
      await prisma.$executeRaw`UPDATE "User" SET "tokenBalance" = ${SIGNUP_TOKENS} WHERE "id" = ${u.id}`
    } catch {}
    user = { id: u.id, email: u.email, password: null, emailVerified: u.emailVerified }
    created = true
  } else if (!user.emailVerified) {
    const hadPassword = !!user.password
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: new Date(), ...(hadPassword ? { password: null } : {}) },
    })
    if (hadPassword) {
      // Import dynamiczny — lib/auth.ts importuje posrednio ten modul.
      const { bumpSessionVersion } = await import("./auth")
      await bumpSessionVersion(user.id).catch(() => {})
    }
  }
  await linkGuestOrders(user.id, user.email).catch((e) => console.error(`[${provider}] order link failed:`, e))
  try {
    await prisma.account.create({
      data: { id: randomUUID(), userId: user.id, type: "oauth", provider, providerAccountId: sub },
    })
    return { userId: user.id, created }
  } catch (e) {
    // Rownolegle logowanie utworzylo juz powiazanie.
    const again = await findOAuthUser(provider, sub)
    if (!again) throw e
    return { userId: again, created }
  }
}

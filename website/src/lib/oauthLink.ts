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

type LinkUser = { id: string; email: string; password: string | null; emailVerified: Date | null }

/**
 * Konto o tym adresie bez wzgledu na wielkosc liter (stare konta zapisane jak "Jan@…").
 * Gdy pasuje kilka, wybor jest staly: najpierw potwierdzone (niepotwierdzone "jan@…"
 * mogl zalozyc ktos obcy obok prawdziwego "Jan@…"), potem zapisane malymi literami —
 * to samo, na ktore loguje haslo — potem najstarsze.
 */
async function userByVerifiedEmail(email: string): Promise<LinkUser | null> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE "email" = ${email} OR lower("email") = ${email}`
  if (!rows.length) return null
  const users = await prisma.user.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    select: { id: true, email: true, password: true, emailVerified: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
  const rank = (u: LinkUser) => (u.emailVerified ? 0 : 2) + (u.email === email ? 0 : 1)
  return users.sort((a, b) => rank(a) - rank(b))[0] ?? null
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
  let user = await userByVerifiedEmail(email)
  if (!user) {
    try {
      user = await prisma.user.create({
        data: { email, name: input.name ?? null, ...(input.image ? { image: input.image } : {}), emailVerified: new Date() },
        select: { id: true, email: true, password: true, emailVerified: true },
      })
      created = true
    } catch (e) {
      // Rownolegle zadanie (podwojne stukniecie, rejestracja haslem) zalozylo juz konto.
      user = await userByVerifiedEmail(email)
      if (!user) throw e
    }
  }
  if (created) {
    try {
      await prisma.$executeRaw`UPDATE "User" SET "tokenBalance" = ${SIGNUP_TOKENS} WHERE "id" = ${user.id}`
    } catch {}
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

// POST /api/mobile/auth/register — rejestracja jak na www (ten sam handler:
// limity, neutralna odpowiedz, mail z linkiem potwierdzajacym). Body:
// { email, password, name?, marketingConsent? }. Po potwierdzeniu adresu
// aplikacja loguje przez /api/mobile/auth/login.
export { POST } from "@/app/api/auth/register/route";

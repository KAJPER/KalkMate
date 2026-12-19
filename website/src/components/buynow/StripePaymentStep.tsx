"use client";

import type { CheckoutBillingDetails, ConfirmedPayment } from "@/components/CheckoutForm";
import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import type { Locale } from "@/lib/i18n";
import { cityWithRegion } from "@/lib/countries";
import { PRODUCT_NAME } from "@/lib/content/shop";
import { CheckoutForm, StripeProvider } from "./lazyPayments";
import type { CheckoutFormData, Quote } from "./shared";

// Etap "payment" dla dostawy poza Polske: Stripe (karta, Klarna...). Kwoty
// z odpowiedzi serwera (K1) — to on wylicza, ile pobierze Stripe.
export default function StripePaymentStep({
  t, lang, clientSecret, quote, form, couponCode, errorMessage, billingDetails,
  fmtMoney, onBack, onSuccess, onError,
}: {
  t: BuyNowCopy;
  lang: Locale;
  clientSecret: string;
  quote: Quote;
  form: CheckoutFormData;
  couponCode: string | null;
  errorMessage: string;
  billingDetails: CheckoutBillingDetails;
  fmtMoney: (cents: number, cur?: string) => string;
  onBack: () => void;
  onSuccess: (payment?: ConfirmedPayment) => void;
  onError: (m: string) => void;
}) {
  const q = quote;
  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h3 className="km-display text-3xl text-[#F2EDE3]">
          {t.payment}
        </h3>
        <button onClick={onBack} className="km-mono-eyebrow text-[#D8FF3D]">
          {t.back}
        </button>
      </div>

      <div className="mb-6 border border-[rgba(242,237,227,0.10)] p-4 space-y-1.5 text-sm">
        <div className="flex justify-between">
          <span className="text-[#F2EDE3]/65">
            {PRODUCT_NAME}{q.quantity > 1 ? ` × ${q.quantity}` : ""}
            {q.quantity > 1 && (
              <span className="block text-xs text-[#F2EDE3]/55">{fmtMoney(q.unitCents, q.currency)} {t.perUnit}</span>
            )}
          </span>
          <span className="text-[#F2EDE3]">{fmtMoney(q.subtotalCents, q.currency)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#F2EDE3]/65">{t.shipping}</span>
          {q.shippingCents === 0
            ? <span className="km-mono-eyebrow text-[#D8FF3D]">{t.free}</span>
            : <span className="text-[#F2EDE3]">{fmtMoney(q.shippingCents, q.currency)}</span>}
        </div>
        {form.city && (
          <div className="text-xs text-[#F2EDE3]/55 pt-1">
            ↳ {form.street}, {cityWithRegion(form.city, form.region)} · {form.country}
          </div>
        )}
        {q.discountCents > 0 && (
          <div className="flex justify-between">
            <span className="text-[#D8FF3D]">{t.couponTag}{couponCode ? ` ${couponCode}` : ""}</span>
            <span className="text-[#D8FF3D]">−{fmtMoney(q.discountCents, q.currency)}</span>
          </div>
        )}
        <div className="flex justify-between pt-3 border-t border-[rgba(242,237,227,0.10)] mt-2">
          <span className="km-mono-eyebrow text-[#F2EDE3]">{t.total}</span>
          <span className="km-display text-2xl text-[#F2EDE3]">
            {fmtMoney(q.amount, q.currency)}
          </span>
        </div>
      </div>

      {errorMessage && (
        <div className="mb-4 border border-[#FF4D2E]/40 bg-[#FF4D2E]/[0.06] p-3">
          <p className="text-sm text-[#FF4D2E]">{errorMessage}</p>
        </div>
      )}

      <StripeProvider clientSecret={clientSecret} lang={lang}>
        <CheckoutForm
          onSuccess={onSuccess}
          onError={onError}
          lang={lang}
          amountCents={q.amount}
          currency={q.currency}
          billingDetails={billingDetails}
        />
      </StripeProvider>
    </div>
  );
}

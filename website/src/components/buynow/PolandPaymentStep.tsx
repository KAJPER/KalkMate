"use client";

import { motion } from "framer-motion";
import type { InPostPoint } from "@/components/InPostGeowidget";
import type { CheckoutBillingDetails, ConfirmedPayment } from "@/components/CheckoutForm";
import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import type { Locale } from "@/lib/i18n";
import type { ShopCurrency } from "@/lib/content/shop";
import { CheckoutForm, P24CheckoutForm, StripeProvider } from "./lazyPayments";
import type { AppliedCoupon, CheckoutFormData, UnitPersonalization } from "./shared";
import type { ServerPayment } from "./useCheckoutQuote";

// Etap "payment" dla dostawy do Polski: P24 (BLIK / karta / PayPo — body
// zapytania buduje P24CheckoutForm) + Klarna przez Stripe jako alternatywa.
export default function PolandPaymentStep({
  t, lang, form, selectedPoint, currency, productCents, orderQty, subtotalCents, personalizations,
  shippingCents, discountCents, totalCents, appliedCoupon, personalizeConsent,
  klarna, klarnaLoading, klarnaError, errorMessage, billingDetails,
  onStartKlarna, onBack, onSuccess, onError, onCouponRejected,
}: {
  t: BuyNowCopy;
  lang: Locale;
  form: CheckoutFormData;
  selectedPoint: InPostPoint | null;
  currency: ShopCurrency;
  productCents: number;
  orderQty: number;
  subtotalCents: number;
  personalizations: UnitPersonalization[];
  shippingCents: number;
  discountCents: number;
  totalCents: number;
  appliedCoupon: AppliedCoupon | null;
  personalizeConsent: boolean;
  /** PaymentIntent Klarny dla AKTUALNEGO zamowienia (null = jeszcze nie utworzony). */
  klarna: ServerPayment | null;
  klarnaLoading: boolean;
  klarnaError: string;
  errorMessage: string;
  billingDetails: CheckoutBillingDetails;
  onStartKlarna: () => void;
  onBack: () => void;
  onSuccess: (payment?: ConfirmedPayment) => void;
  onError: (m: string) => void;
  onCouponRejected: (data: { error?: string; reason?: string }) => string;
}) {
  return (
    <P24CheckoutForm
      formData={form}
      selectedPoint={selectedPoint}
      isPoland
      currency={currency}
      productCents={productCents}
      quantity={orderQty}
      subtotalCents={subtotalCents}
      personalizations={personalizations}
      shippingCents={shippingCents}
      discountCents={discountCents}
      totalCents={totalCents}
      appliedCoupon={appliedCoupon}
      couponCode={appliedCoupon?.code || null}
      onSuccess={onSuccess}
      onError={onError}
      onBack={onBack}
      lang={lang}
      personalizeConsent={personalizeConsent}
      onCouponRejected={onCouponRejected}
      footer={
        <div className="mt-1">
          <div className="my-4 flex items-center gap-3">
            <div className="flex-1 h-px bg-[rgba(242,237,227,0.10)]" />
            <span className="text-xs text-[#F2EDE3]/55 km-mono-eyebrow">{t.or}</span>
            <div className="flex-1 h-px bg-[rgba(242,237,227,0.10)]" />
          </div>
          {klarnaError && (
            <div className="mb-3 border border-[#FF4D2E]/40 bg-[#FF4D2E]/[0.06] p-3">
              <p className="text-sm text-[#FF4D2E]">{klarnaError}</p>
            </div>
          )}
          {/* Blad platnosci Klarna (onError -> stage "error") — wczesniej nie byl nigdzie pokazywany */}
          {errorMessage && (
            <div className="mb-3 border border-[#FF4D2E]/40 bg-[#FF4D2E]/[0.06] p-3">
              <p className="text-sm text-[#FF4D2E]">{errorMessage}</p>
            </div>
          )}
          {!klarna ? (
            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={onStartKlarna}
              disabled={klarnaLoading}
              className="w-full flex items-center gap-4 p-4 border border-[rgba(242,237,227,0.18)] hover:border-[#D8FF3D] transition-colors disabled:opacity-50"
            >
              <div className="w-10 h-10 border border-[rgba(242,237,227,0.25)] flex items-center justify-center flex-shrink-0">
                {klarnaLoading
                  ? <svg className="animate-spin h-4 w-4 text-[#F2EDE3]/60" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                  : <svg width="20" height="14" viewBox="0 0 24 17" fill="none"><rect x="0.5" y="0.5" width="23" height="16" rx="1.5" stroke="#F2EDE3" strokeOpacity="0.6"/><rect y="4" width="24" height="3" fill="#F2EDE3" fillOpacity="0.15"/><rect x="2" y="10" width="6" height="2" rx="0.5" fill="#F2EDE3" fillOpacity="0.6"/></svg>}
              </div>
              <div className="text-left">
                <p className="text-sm text-[#F2EDE3] font-medium">{t.klarnaTitle}</p>
                <p className="text-xs text-[#F2EDE3]/55 mt-0.5">{t.klarnaSub}</p>
              </div>
              <span className="ml-auto text-[#F2EDE3]/55">→</span>
            </motion.button>
          ) : (
            <StripeProvider clientSecret={klarna.clientSecret} lang={lang}>
              <CheckoutForm
                onSuccess={onSuccess}
                onError={onError}
                lang={lang}
                amountCents={klarna.quote.amount}
                currency={klarna.quote.currency}
                billingDetails={billingDetails}
              />
            </StripeProvider>
          )}
        </div>
      }
    />
  );
}

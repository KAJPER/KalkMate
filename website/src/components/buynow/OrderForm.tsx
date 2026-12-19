"use client";

import type { InPostPoint } from "@/components/InPostGeowidget";
import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import { localePath, type Locale } from "@/lib/i18n";
import { MAX_ORDER_QUANTITY } from "@/lib/content/shop";
import { dialCode, postcodeHint, regionsFor, showsOptionalRegion } from "@/lib/countries";
import CouponField from "./CouponField";
import OrderSummary from "./OrderSummary";
import PersonalizationFields from "./PersonalizationFields";
import { COUNTRIES, NO_POSTCODE, formatPlPostcode, inputClass, type CheckoutFormData, type UnitPersonalization } from "./shared";
import type { CouponState } from "./useCoupon";
import type { useLocalPricing } from "./useCheckoutQuote";

type Pricing = ReturnType<typeof useLocalPricing>;

// Etap "form": dane do wysylki, ilosc, kupon, personalizacja, zgody.
export default function OrderForm({
  t, lang, form, worldCountries, sessionEmail, sessionLoading, pricing, isEU,
  coupon, selectedPoint, errorMessage, busy, creatingIntent,
  sameCode, unitAt, setUnit, personalizeConsent,
  onSubmit, onCountryChange, onQuantityChange, onFormChange, onNameChange, onNameBlur,
  onSignIn, onOpenMap, onCouponToggle, onApplyCoupon, onSameCodeChange, onPersonalizeConsentChange,
  fmtMoney,
}: {
  t: BuyNowCopy;
  lang: Locale;
  /** Dane formularza do wyswietlenia (email/imie z konta juz uwzglednione). */
  form: CheckoutFormData;
  worldCountries: { code: string; name: string }[];
  sessionEmail: string;
  sessionLoading: boolean;
  pricing: Pricing;
  isEU: boolean;
  coupon: CouponState;
  selectedPoint: InPostPoint | null;
  errorMessage: string;
  /** Przycisk "dalej" zablokowany (tworzenie platnosci albo sprawdzanie kuponu). */
  busy: boolean;
  creatingIntent: boolean;
  sameCode: boolean;
  unitAt: (i: number) => UnitPersonalization;
  setUnit: (i: number, patch: Partial<UnitPersonalization>) => void;
  personalizeConsent: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onCountryChange: (country: string) => void;
  onQuantityChange: (q: number) => void;
  onFormChange: (patch: Partial<CheckoutFormData>) => void;
  onNameChange: (name: string) => void;
  onNameBlur: () => void;
  onSignIn: () => void;
  onOpenMap: () => void;
  onCouponToggle: () => void;
  onApplyCoupon: () => void;
  onSameCodeChange: (v: boolean) => void;
  onPersonalizeConsentChange: (v: boolean) => void;
  fmtMoney: (cents: number) => string;
}) {
  const isPoland = form.country === "PL";
  const regionOptions = regionsFor(form.country);
  const postcodeOptional = NO_POSTCODE.has(form.country);
  const regionLabel =
    form.country === "US" ? t.regionUS : form.country === "CA" ? t.regionCA : form.country === "AU" ? t.regionAU : t.region;
  const { orderQty, maxQty, shippingCents } = pricing;

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <h3 className="km-display text-3xl text-[#F2EDE3]">
        {t.shippingDetails}
      </h3>

      {/* Kraj dostawy NA GORZE — od niego zalezy wysylka i waluta w podsumowaniu ponizej */}
      <div>
        <label htmlFor="km-co-country" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
          {t.deliveryCountry}
        </label>
        <select
          id="km-co-country"
          autoComplete="country"
          value={form.country}
          onChange={(e) => onCountryChange(e.target.value)}
          className={inputClass + " cursor-pointer"}
        >
          <optgroup label={t.popularCountries}>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </optgroup>
          <optgroup label={t.allCountries}>
            {worldCountries.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </optgroup>
        </select>
      </div>

      {/* Ilosc — 1..maxQty (MAX_ORDER_QUANTITY / stan magazynu) */}
      <div className="flex items-center justify-between gap-4 border border-[rgba(242,237,227,0.10)] p-4">
        <div className="min-w-0">
          <p className="km-mono-eyebrow text-[#F2EDE3]/55">{t.quantityLabel}</p>
          <p className="km-mono-eyebrow text-[#F2EDE3]/55 text-[10px] mt-1">
            {maxQty < MAX_ORDER_QUANTITY ? t.quantityStockLimit(maxQty) : t.quantityLimit(MAX_ORDER_QUANTITY)}
          </p>
        </div>
        <div className="flex items-center border border-[rgba(242,237,227,0.20)] flex-shrink-0">
          <button type="button" onClick={() => onQuantityChange(orderQty - 1)} disabled={orderQty <= 1}
            aria-label={t.decrease} className="w-10 h-10 flex items-center justify-center text-[#F2EDE3] text-lg hover:bg-[#F2EDE3] hover:text-[#0B0B0B] transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#F2EDE3]">−</button>
          <span className="w-10 text-center km-display text-xl text-[#F2EDE3]" aria-live="polite">{orderQty}</span>
          <button type="button" onClick={() => onQuantityChange(orderQty + 1)} disabled={orderQty >= maxQty}
            aria-label={t.increase} className="w-10 h-10 flex items-center justify-center text-[#F2EDE3] text-lg hover:bg-[#F2EDE3] hover:text-[#0B0B0B] transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#F2EDE3]">+</button>
        </div>
      </div>

      <OrderSummary
        t={t}
        orderQty={orderQty}
        productCents={pricing.productCents}
        subtotalCents={pricing.subtotalCents}
        isPoland={isPoland}
        isEU={isEU}
        shippingCents={shippingCents}
        appliedCoupon={coupon.applied}
        couponCurrent={pricing.couponCurrent}
        couponLoading={coupon.loading}
        discountCents={pricing.discountCents}
        totalCents={pricing.totalCents}
        fmtMoney={fmtMoney}
      />

      <CouponField
        t={t}
        coupon={coupon}
        couponCurrent={pricing.couponCurrent}
        discountCents={pricing.discountCents}
        fmtMoney={fmtMoney}
        onToggle={onCouponToggle}
        onApply={onApplyCoupon}
      />

      <div>
        <label htmlFor="km-co-name" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
          {t.fullName}
        </label>
        <input id="km-co-name" type="text" required autoComplete="name" autoCapitalize="words" value={form.name}
          onChange={(e) => onNameChange(e.target.value)}
          onBlur={onNameBlur}
          className={inputClass} />
      </div>
      <div>
        <label htmlFor="km-co-email" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">{t.email}</label>
        <input id="km-co-email" type="email" inputMode="email" required value={form.email} autoComplete="email"
          autoCapitalize="none" spellCheck={false}
          readOnly={!!sessionEmail}
          aria-readonly={!!sessionEmail}
          onChange={(e) => { if (!sessionEmail) onFormChange({ email: e.target.value }); }}
          className={inputClass + (sessionEmail ? " opacity-60 cursor-not-allowed focus:border-[rgba(242,237,227,0.18)]" : "")} />
        {sessionEmail ? (
          <p className="text-xs text-[#F2EDE3]/55 mt-1.5">{t.emailFromAccount}</p>
        ) : !sessionLoading && (
          <p className="text-xs text-[#F2EDE3]/55 mt-1.5">
            {t.emailGuest}{" "}
            <button type="button" onClick={onSignIn} className="text-[#D8FF3D] hover:underline">{t.haveAccount}</button>
          </p>
        )}
        <p className="text-xs text-[#F2EDE3]/55 mt-1.5">{t.paymentReminderNote}</p>
      </div>
      <div>
        <label htmlFor="km-co-phone" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
          {t.phone}
        </label>
        <input id="km-co-phone" type="tel" inputMode="tel" required autoComplete="tel" value={form.phone}
          onChange={(e) => onFormChange({ phone: e.target.value })}
          onFocus={() => {
            if (!form.phone.trim() && dialCode(form.country)) {
              onFormChange({ phone: `${dialCode(form.country)} ` });
            }
          }}
          placeholder={dialCode(form.country) ? `${dialCode(form.country)} …` : undefined}
          className={inputClass} />
        {!isPoland && <p className="text-xs text-[#F2EDE3]/55 mt-1.5">{t.phoneHint}</p>}
      </div>

      {/* Address */}
      <div className="border border-[rgba(242,237,227,0.10)] p-4 space-y-3">
        <p className="km-mono-eyebrow text-[#D8FF3D] text-xs">
          {t.invoiceAddress}
        </p>
        <div>
          <label htmlFor="km-co-street" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
            {t.street}
          </label>
          <input id="km-co-street" type="text" required autoComplete="address-line1" value={form.street}
            onChange={(e) => onFormChange({ street: e.target.value })}
            className={inputClass}
            placeholder={t.streetPlaceholder} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="km-co-postcode" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
              {t.postcode}{postcodeOptional && <span className="normal-case tracking-normal"> ({t.optional})</span>}
            </label>
            {/* PL: klawiatura numeryczna + automatyczny myslnik (iOS nie ma "-"
                na klawiaturze numerycznej). Inne kraje: dowolny format (GB, CA
                maja litery); opcjonalny tylko tam, gdzie kodow nie ma. */}
            <input id="km-co-postcode" type="text" required={!postcodeOptional} autoComplete="postal-code"
              inputMode={isPoland ? "numeric" : "text"}
              autoCapitalize={isPoland ? undefined : "characters"}
              value={form.postcode}
              onChange={(e) => onFormChange({ postcode: isPoland ? formatPlPostcode(e.target.value) : e.target.value })}
              className={inputClass}
              placeholder={postcodeHint(form.country) || t.postcodePlaceholder}
              pattern={isPoland ? "\\d{2}-\\d{3}" : undefined}
              title={isPoland ? "00-000" : undefined} />
          </div>
          <div>
            <label htmlFor="km-co-city" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
              {t.city}
            </label>
            <input id="km-co-city" type="text" required autoComplete="address-level2" value={form.city}
              onChange={(e) => onFormChange({ city: e.target.value })}
              className={inputClass}
              placeholder={t.cityPlaceholder} />
          </div>
        </div>
        {regionOptions ? (
          <div>
            <label htmlFor="km-co-region" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">{regionLabel}</label>
            <select id="km-co-region" required autoComplete="address-level1" value={form.region}
              onChange={(e) => onFormChange({ region: e.target.value })}
              className={inputClass + " cursor-pointer"}>
              <option value="">{t.regionChoose}</option>
              {regionOptions.map((r) => (
                <option key={r.code} value={r.code}>{r.name}</option>
              ))}
            </select>
          </div>
        ) : showsOptionalRegion(form.country) ? (
          <div>
            <label htmlFor="km-co-region" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">{t.regionOptional}</label>
            <input id="km-co-region" type="text" autoComplete="address-level1" value={form.region} maxLength={60}
              onChange={(e) => onFormChange({ region: e.target.value })}
              className={inputClass} />
          </div>
        ) : null}
      </div>

      {/* InPost picker — only Poland */}
      {isPoland && (
        <div>
          <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">{t.pickupPoint}</label>
          {selectedPoint ? (
            <div className="flex items-center justify-between p-3 border border-[#D8FF3D]/50 bg-[#D8FF3D]/[0.05]">
              <div className="min-w-0">
                <p className="text-sm text-[#F2EDE3] truncate">{selectedPoint.name}</p>
                <p className="text-xs text-[#F2EDE3]/50 truncate">
                  {selectedPoint.address.line1}, {selectedPoint.address.line2}
                </p>
              </div>
              <button type="button" onClick={onOpenMap} className="km-mono-eyebrow text-[#D8FF3D] ml-3">
                {t.changePoint}
              </button>
            </div>
          ) : (
            <button type="button" onClick={onOpenMap}
              className={`w-full px-4 py-3 border border-dashed hover:border-[#D8FF3D] hover:text-[#F2EDE3] km-mono-eyebrow transition-colors ${
                errorMessage === t.errPickupPoint ? "border-[#FF4D2E] text-[#F2EDE3]" : "border-[rgba(242,237,227,0.25)] text-[#F2EDE3]/60"
              }`}>
              {t.selectParcel}
            </button>
          )}
          {/* Blad przy polu (przycisk "dalej" nie jest juz wyszarzony bez paczkomatu). */}
          {!selectedPoint && errorMessage === t.errPickupPoint && (
            <p className="text-xs text-[#FF4D2E] mt-2">{t.errPickupPoint}</p>
          )}
        </div>
      )}

      {/* International shipping note */}
      {!isPoland && (
        <div className="border border-[rgba(242,237,227,0.10)] p-4 bg-[#D8FF3D]/[0.03]">
          <p className="km-mono-eyebrow text-[#D8FF3D] text-xs mb-1">{t.intlDeliveryTitle}</p>
          <p className="text-xs text-[#F2EDE3]/60 leading-relaxed">
            {t.intlDeliveryNote1}{" "}
            <strong className="text-[#F2EDE3]">{fmtMoney(shippingCents)}</strong>{" "}
            {t.intlDeliveryNote2}
          </p>
          {/* Poza UE (EU_COUNTRIES z lib/content/shop, bez PL) — clo/VAT importowy po stronie odbiorcy. */}
          {!isEU && (
            <p className="text-xs text-[#F2EDE3]/55 leading-relaxed mt-1.5">{t.customsNote}</p>
          )}
        </div>
      )}

      <PersonalizationFields
        t={t}
        orderQty={orderQty}
        sameCode={sameCode}
        onSameCodeChange={onSameCodeChange}
        unitAt={unitAt}
        setUnit={setUnit}
        consent={personalizeConsent}
        onConsentChange={onPersonalizeConsentChange}
      />

      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" required checked={form.consent}
          onChange={(e) => onFormChange({ consent: e.target.checked })}
          className="mt-1 accent-[#D8FF3D]" />
        <span className="text-xs text-[#F2EDE3]/55 leading-relaxed">
          {t.consent1}<a href={localePath(lang, "/regulamin")} target="_blank" rel="noopener noreferrer" className="underline hover:text-[#D8FF3D]">{t.consentTerms}</a>{t.consent2}
        </span>
      </label>

      {/* Zgoda marketingowa — osobny, NIEobowiazkowy, domyslnie odznaczony
          checkbox (RODO: zgoda nie moze byc warunkiem zakupu). */}
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" checked={form.marketingConsent}
          onChange={(e) => onFormChange({ marketingConsent: e.target.checked })}
          className="mt-1 accent-[#D8FF3D]" />
        <span className="text-xs text-[#F2EDE3]/55 leading-relaxed">{t.newsletterConsent}</span>
      </label>

      {errorMessage && <p className="text-sm text-[#FF4D2E]" role="alert">{errorMessage}</p>}

      <button
        type="submit"
        disabled={busy}
        className={`w-full py-4 km-mono-eyebrow transition-colors ${
          busy
            ? "bg-[#D8FF3D]/30 text-[#0B0B0B]/50 cursor-not-allowed"
            : "bg-[#D8FF3D] text-[#0B0B0B] hover:bg-[#F2EDE3]"
        }`}
      >
        {creatingIntent ? t.loading : t.continueToPayment}
      </button>
    </form>
  );
}

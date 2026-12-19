"use client";

import dynamic from "next/dynamic";

// Stripe.js (js.stripe.com) i formularze platnosci laduja sie dopiero, gdy sa
// potrzebne (otwarty modal / etap platnosci) — nie na kazdym wejsciu na landing.
const PaymentLoading = () => (
  <div className="flex items-center justify-center py-10">
    <svg className="animate-spin h-6 w-6 text-[#D8FF3D]" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  </div>
);
export const StripeProvider = dynamic(() => import("@/components/StripeProvider"), { ssr: false, loading: PaymentLoading });
export const CheckoutForm = dynamic(() => import("@/components/CheckoutForm"), { ssr: false, loading: PaymentLoading });
export const P24CheckoutForm = dynamic(() => import("@/components/P24CheckoutForm"), { ssr: false, loading: PaymentLoading });

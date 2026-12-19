"use client";

import { useEffect, useRef } from "react";
import type { GcrWindow } from "./shared";

// Google Customer Reviews — tylko dla platnosci potwierdzonej przez API
// (Stripe PI succeeded / P24 status paid), nie z samego ?redirect_status=succeeded.
export function useGoogleCustomerReviews(confirmedOrderId: string | null, customerEmail: string, country: string) {
  const rendered = useRef(false);
  useEffect(() => {
    if (!confirmedOrderId || rendered.current) return;
    if (!customerEmail) return; // sesja jeszcze sie laduje — efekt odpali sie ponownie
    rendered.current = true;
    const deliveryDate = new Date();
    deliveryDate.setDate(deliveryDate.getDate() + 28);
    const estimatedDelivery = deliveryDate.toISOString().slice(0, 10);
    const orderId = confirmedOrderId;
    const w = window as GcrWindow;
    w.renderOptIn = function () {
      w.gapi?.load("surveyoptin", function () {
        w.gapi?.surveyoptin.render({
          merchant_id: 5808165395,
          order_id: orderId,
          email: customerEmail,
          delivery_country: country === "OTHER" ? "US" : country,
          estimated_delivery_date: estimatedDelivery,
          products: [{ gtin: "5904224900012" }],
        });
      });
    };
    if (!w.gapi) {
      const script = document.createElement("script");
      script.src = "https://apis.google.com/js/platform.js?onload=renderOptIn";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    } else {
      w.renderOptIn();
    }
  }, [confirmedOrderId, customerEmail, country]);
}

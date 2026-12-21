import { describe, expect, it } from "vitest";
import { mapInPostStatus } from "@/lib/inpostTracking";
import { _mapBaseCourierStatus } from "@/lib/basecourierTracking";

describe("mapInPostStatus", () => {
  it("paczka juz w sieci InPost = wyslane", () => {
    for (const s of [
      "dispatched_by_sender", "dispatched_by_sender_to_pok", "taken_by_courier", "taken_by_courier_from_pok",
      "adopted_at_sorting_center", "out_for_delivery", "out_for_delivery_to_address", "pickup_reminder_sent_address",
      "ready_to_pickup_from_pok", "readdressed", "delay_in_delivery", "unstack_from_box_machine",
    ]) expect(mapInPostStatus(s), s).toBe("shipped");
  });
  it("sama etykieta = bez zmian (paczka wciaz u nas)", () => {
    for (const s of ["created", "offers_prepared", "offer_selected", "confirmed", "other", "missing"])
      expect(mapInPostStatus(s), s).toBeNull();
  });
  it("w Paczkomacie / odebrana = zrealizowane, zwrot = flaga", () => {
    expect(mapInPostStatus("ready_to_pickup")).toBe("fulfilled");
    expect(mapInPostStatus("delivered")).toBe("fulfilled");
    expect(mapInPostStatus("returned_to_sender")).toBe("return");
  });
});

describe("Base Courier — kody z zywych danych", () => {
  const ev = (code: string) => ({ status: "x", statusDesc: null, blStatusMapped: code, delivered: false, eventTime: null });
  it("mapuje kody DPD/UPS", () => {
    expect(_mapBaseCourierStatus(ev("STATUS_COLLECTED"))).toBe("shipped");
    expect(_mapBaseCourierStatus(ev("STATUS_CARRIERONWAY"))).toBe("shipped");
    expect(_mapBaseCourierStatus(ev("STATUS_CREATE"))).toBeNull();
    expect(_mapBaseCourierStatus(ev("STATUS_UNDELIVERED"))).toBe("return");
  });
});

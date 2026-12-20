import { describe, expect, it } from "vitest";
import { _mapBaseCourierStatus as map, descSaysShipped } from "@/lib/basecourierTracking";

const ev = (status: string, statusDesc: string | null) => ({ status, statusDesc, blStatusMapped: null, delivered: false, eventTime: null });

describe("Base Courier — status z opisu zdarzenia (UPS Access Point)", () => {
  it("paczka w UPS Access Point = wyslane", () => {
    expect(map(ev("X_UNKNOWN", "Oddział UPS Access Point™ przygotował paczkę do zwrotu lub odbioru przez UPS."))).toBe("shipped");
    expect(map(ev("", "Dropped off at UPS Access Point"))).toBe("shipped");
    expect(map(ev("?", "In Transit"))).toBe("shipped");
  });
  it("etykieta utworzona / jeszcze nie odebrana = bez zmian", () => {
    expect(map(ev("X", "Nadawca utworzył etykietę, firma UPS jeszcze nie odebrała paczki."))).toBeNull();
    expect(map(ev("X", "Shipper created a label, UPS has not received the package yet."))).toBeNull();
    expect(map(ev("STATUS_CREATE", "Paczka w drodze"))).toBeNull();
    expect(map(ev("X", "Nadaj przesyłkę"))).toBeNull();
    expect(descSaysShipped(null)).toBe(false);
  });
  it("opis nie daje dostarczenia ani zwrotu (tylko kod)", () => {
    expect(map(ev("X", "Delivered to customer"))).toBeNull();
    expect(map(ev("STATUS_DELIVERED", null))).toBe("fulfilled");
  });
});

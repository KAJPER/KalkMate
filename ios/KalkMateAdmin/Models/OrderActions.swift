import Foundation

/// Akcje na zamówieniu wspólne dla kolejki realizacji i szczegółów (jak `queue.rs` w Rust).
@MainActor
enum OrderActions {
    static func path(_ id: String, _ suffix: String = "") -> String {
        "/api/admin/orders/\(enc(id))\(suffix)"
    }

    /// Zmiana statusu realizacji (`PATCH`, klient dostaje maila o zmianie).
    static func setStatus(_ api: APIClient, orderId: String, status: String) async throws {
        _ = try await api.patch(path(orderId), ["fulfillment_status": .string(status)])
    }

    /// Zapis z ekranu szczegółów: status, numer przesyłki, notatki.
    static func save(_ api: APIClient, orderId: String, status: String, tracking: String, notes: String) async throws -> JSON {
        try await api.patch(path(orderId), [
            "fulfillment_status": .string(status),
            "tracking_number": .string(tracking.trimmingCharacters(in: .whitespacesAndNewlines)),
            "notes": .string(notes),
        ])
    }

    /// „Sprawdź status przesyłki” — InPost albo Base Courier.
    static func syncTracking(_ api: APIClient, orderId: String) async throws -> JSON {
        try await api.post(path(orderId, "/tracking-sync"))
    }

    /// Pobiera etykietę istniejącej przesyłki i zapisuje jako PDF w katalogu tymczasowym.
    static func fetchLabel(_ api: APIClient, order: Order) async throws -> LabelFile {
        let data = try await api.download(path(order.id, "/basecourier/label"))
        guard isPDF(data) else {
            throw APIError.message("\(order.orderNumber): Base Courier nie zwrócił etykiety PDF")
        }
        return try writeTemp(data, name: "etykieta-\(order.orderNumber)")
    }

    /// Nadanie InPost Paczkomat przez Base Courier (PŁATNE) + pobranie etykiety.
    /// Zwraca etykietę (jeśli już gotowa) i komunikat.
    static func shipInPost(_ api: APIClient, order: Order) async throws -> (LabelFile?, String) {
        guard order.canShipInPost else {
            throw APIError.message("To zamówienie nadasz w aplikacji desktop (wybór kuriera).")
        }
        let r = try await api.post(path(order.id, "/basecourier"))
        if r["ok"].bool != true {
            throw APIError.message("\(order.orderNumber): \(r["error"].string ?? "nieznany błąd")")
        }
        do {
            let file = try await fetchLabel(api, order: order)
            return (file, "\(order.orderNumber): nadano, etykieta gotowa")
        } catch {
            // Nadanie się udało, ale etykieta bywa gotowa dopiero po chwili.
            return (nil, "\(order.orderNumber): nadano — etykieta jeszcze niegotowa, pobierz ją za chwilę")
        }
    }

    static func isPDF(_ data: Data) -> Bool {
        data.starts(with: Array("%PDF".utf8))
    }

    private static func writeTemp(_ data: Data, name: String) throws -> LabelFile {
        let safe = name.map { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" ? $0 : "-" }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(String(safe) + ".pdf")
        try data.write(to: url, options: [.atomic, .completeFileProtection])
        return LabelFile(url: url)
    }
}

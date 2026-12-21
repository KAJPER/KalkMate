import Foundation

/// Personalizacja jednej sztuki (kod AI + imię na etykietę).
struct OrderUnit: Hashable, Sendable {
    var code: String
    var name: String

    init(code: String, name: String) {
        self.code = code
        self.name = name
    }

    init(json: JSON) {
        code = json["code"].str
        name = json["name"].str
    }
}

/// Źródło wizyty, z której przyszło zamówienie (pierwsze / ostatnie dotknięcie).
struct AttributionTouch: Hashable, Sendable {
    var channel: String
    var source: String
    var campaign: String
    var at: Date?

    init?(json: JSON) {
        guard let ch = json["channel"].string else { return nil }
        channel = ch
        source = json["source"].str
        campaign = json["campaign"].str
        at = json["at"].date
    }
}

/// Zamówienie — wspólny model dla listy (`GET /api/admin/orders`) i szczegółów
/// (`GET /api/admin/orders/{id}` → `{ order: … }`). Pola jak w `Order` z Rust.
struct Order: Identifiable, Hashable, JSONModel {
    var id: String
    var orderNumber: String
    /// Grosze / centy.
    var amount: Int
    var currency: String
    /// Status płatności (`succeeded`, `requires_payment_method`, `canceled`, `refunded`…).
    var status: String
    var created: Date?
    /// Opłacenie; `nil` dla starych zamówień bez `paidAt` (i nieopłaconych). Tylko w liście.
    var paidAt: Date?
    var customerName: String
    var customerEmail: String
    var customerPhone: String
    /// Kod kraju (puste w API = PL).
    var customerCountry: String
    /// Lista: „ulica, kod, miasto” w jednym polu; szczegóły: osobne pola.
    var customerAddress: String
    var addressStreet: String
    var addressPostcode: String
    var addressCity: String
    var pickupPoint: String
    var pickupPointAddress: String
    var fulfillmentStatus: String
    var trackingNumber: String
    var shippedAt: Date?
    var personalizedCode: String?
    var personalizedName: String?
    /// Jest przesyłka Base Courier (etykieta do pobrania).
    var hasShipment: Bool
    /// Nadanie Base Courier w toku / niepewne — nie nadawać ponownie.
    var shipmentUncertain: Bool
    var furgonetkaStatus: String
    var furgonetkaPackageId: String
    var adminNotes: String
    /// Liczba sztuk (≥ 1).
    var quantity: Int
    var personalizations: [OrderUnit]
    var product: String
    var paymentProvider: String
    var invoiceSentAt: Date?
    var attributionFirst: AttributionTouch?
    var attributionLast: AttributionTouch?

    init(json j: JSON) {
        id = j["id"].str
        orderNumber = j["order_number"].str
        amount = j["amount"].int ?? 0
        currency = j["currency"].string ?? "pln"
        status = j["status"].str
        created = j["created"].date
        paidAt = j["paid_at"].date
        customerName = j["customer_name"].str
        customerEmail = j["customer_email"].str
        customerPhone = j["customer_phone"].str
        customerCountry = j["customer_country"].str
        addressStreet = j["customer_address_street"].str
        addressPostcode = j["customer_address_postcode"].str
        addressCity = j["customer_address_city"].str
        if let a = j["customer_address"].string {
            customerAddress = a
        } else {
            customerAddress = [addressStreet, addressPostcode, addressCity].filter { !$0.isEmpty }.joined(separator: ", ")
        }
        pickupPoint = j["pickup_point"].str
        pickupPointAddress = j["pickup_point_address"].str
        let fs = j["fulfillment_status"].str
        fulfillmentStatus = fs.isEmpty ? "unfulfilled" : fs
        trackingNumber = j["tracking_number"].str
        shippedAt = j["shipped_at"].date
        personalizedCode = j["personalized_code"].string
        personalizedName = j["personalized_name"].string
        furgonetkaStatus = j["furgonetka_status"].str
        furgonetkaPackageId = j["furgonetka_package_id"].str
        // Lista ma gotowe `has_shipment`; szczegóły — wyliczamy jak serwer.
        hasShipment = j["has_shipment"].bool ?? (furgonetkaStatus == "basecourier" && !furgonetkaPackageId.isEmpty)
        shipmentUncertain = j["shipment_uncertain"].bool ?? (furgonetkaStatus == "basecourier_pending")
        adminNotes = j["admin_notes"].str
        quantity = max(1, j["quantity"].int ?? 1)
        personalizations = j["personalizations"].array.map(OrderUnit.init(json:))
        product = j["product"].string ?? "KalkMate"
        paymentProvider = j["payment_provider"].str
        invoiceSentAt = j["invoice_sent_at"].date
        let attr = j["attribution"]
        attributionFirst = AttributionTouch(json: attr["first"])
        attributionLast = AttributionTouch(json: attr["last"])
    }

    /// Kraj (puste = PL).
    var country: String { customerCountry.isEmpty ? "PL" : customerCountry.uppercased() }

    /// Status realizacji (puste = nieruszone).
    var stage: String { fulfillmentStatus.isEmpty ? "unfulfilled" : fulfillmentStatus }

    /// Od kiedy zamówienie czeka: opłacenie, a dla starych bez `paidAt` — utworzenie.
    var waitingSince: Date? { paidAt ?? created }

    var isPaid: Bool { status == "succeeded" || status == "paid" }

    /// Kwalifikuje się do nadania InPost Paczkomat z telefonu (jak `can_ship_inpost` w Rust).
    var canShipInPost: Bool {
        isPaid && !hasShipment && !shipmentUncertain && country == "PL" && !pickupPoint.isEmpty
    }

    /// Imiona z personalizacji (albo starego pojedynczego pola).
    var unitNames: [String] {
        var names = personalizations.map { $0.name.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        if names.isEmpty, let n = personalizedName?.trimmingCharacters(in: .whitespaces), !n.isEmpty {
            names.append(n)
        }
        return names
    }

    /// Sztuki do pokazania w szczegółach (personalizacje albo stara para pól).
    var units: [OrderUnit] {
        if !personalizations.isEmpty { return personalizations }
        if personalizedCode != nil || personalizedName != nil {
            return [OrderUnit(code: personalizedCode ?? "", name: personalizedName ?? "")]
        }
        return []
    }

    var quantityText: String { "\(quantity) szt." }

    var amountText: String { Fmt.money(amount, currency) }

    /// Link do śledzenia InPost (numer przesyłki InPost ma 24 cyfry).
    var trackingURL: URL? {
        let n = trackingNumber.trimmingCharacters(in: .whitespaces)
        guard !n.isEmpty else { return nil }
        return URL(string: "https://inpost.pl/sledzenie-przesylek?number=\(enc(n))")
    }

    var looksLikeInPostNumber: Bool {
        let n = trackingNumber.trimmingCharacters(in: .whitespaces)
        return n.count == 24 && n.allSatisfy(\.isNumber)
    }
}

// MARK: - Lista

struct OrderCounts: Hashable, Sendable {
    var toShip: Int?
    var unpaid: Int?
    var packing: Int?
    var shipped: Int?
    var all: Int?

    init(json: JSON) {
        toShip = json["to_ship"].int
        unpaid = json["unpaid"].int
        packing = json["packing"].int
        shipped = json["shipped"].int
        all = json["all"].int
    }

    func count(for view: OrderView) -> Int? {
        switch view {
        case .toShip: return toShip
        case .unpaid: return unpaid
        case .packing: return packing
        case .shipped: return shipped
        case .all: return all
        }
    }
}

struct OrderListResponse: JSONModel {
    var orders: [Order]
    var counts: OrderCounts
    var hasMore: Bool
    var nextOffset: Int

    init(json: JSON) {
        orders = json["orders"].array.map(Order.init(json:))
        counts = OrderCounts(json: json["counts"])
        hasMore = json["has_more"].bool ?? false
        nextOffset = json["next_offset"].int ?? orders.count
    }
}

/// `GET /api/admin/orders/{id}` → `{ order: {...} }`.
struct OrderDetailResponse: JSONModel {
    var order: Order

    init(json: JSON) {
        order = Order(json: json["order"].isNull ? json : json["order"])
    }
}

/// Widoki listy zamówień (parametr `view`).
enum OrderView: String, CaseIterable, Identifiable, Sendable {
    // „Wszystkie” pierwsze — domyślny widok listy, widoczny bez przewijania chipów.
    case all
    case toShip = "to_ship"
    case unpaid
    case packing
    case shipped

    var id: String { rawValue }

    var label: String {
        switch self {
        case .toShip: return "Do wysłania"
        case .unpaid: return "Nieopłacone"
        case .packing: return "Pakujemy"
        case .shipped: return "W drodze"
        case .all: return "Wszystkie"
        }
    }
}

// MARK: - Statusy

enum PaymentStatus {
    static func badge(_ status: String) -> (String, Tone) {
        switch status {
        case "paid", "succeeded": return ("Opłacone", .success)
        case "pending", "requires_payment_method", "requires_confirmation": return ("Oczekuje", .warning)
        case "processing": return ("Przetwarzanie", .warning)
        case "requires_action": return ("Wymaga akcji", .warning)
        case "cancelled", "canceled": return ("Anulowane", .danger)
        case "failed": return ("Nieudana", .danger)
        case "refunded": return ("Zwrócone", .danger)
        case "partially_refunded": return ("Częściowy zwrot", .warning)
        case "": return ("—", .neutral)
        default: return (status, .neutral)
        }
    }

    static func providerLabel(_ p: String) -> String {
        switch p.lowercased() {
        case "p24", "przelewy24": return "Przelewy24"
        case "stripe": return "Stripe"
        case "": return "—"
        default: return p
        }
    }
}

enum FulfillmentStatus {
    /// Kolejność i etykiety jak `FULFILLMENT` w Rust (allowlista serwera).
    static let all: [(key: String, label: String)] = [
        ("unfulfilled", "Niezrealizowane"),
        ("in_progress", "W realizacji"),
        ("packing", "Pakujemy"),
        ("shipped", "Wysłane"),
        ("fulfilled", "Zrealizowane"),
        ("cancelled", "Anulowane"),
    ]

    static func label(_ s: String) -> String {
        all.first { $0.key == s }?.label ?? (s.isEmpty ? "—" : s)
    }

    static func tone(_ s: String) -> Tone {
        switch s {
        case "in_progress": return .info
        case "packing": return .warning
        case "shipped", "fulfilled": return .success
        case "cancelled": return .danger
        default: return .neutral
        }
    }

    static func symbol(_ s: String) -> String {
        switch s {
        case "in_progress": return "hammer"
        case "packing": return "shippingbox"
        case "shipped": return "truck.box"
        case "fulfilled": return "checkmark.seal"
        case "cancelled": return "xmark.circle"
        default: return "circle.dashed"
        }
    }
}

// MARK: - Śledzenie przesyłki (`POST …/tracking-sync`)

struct TrackingEvent: Hashable, Sendable {
    var when: Date?
    var whenRaw: String
    var text: String
}

struct TrackingInfo: Hashable, Sendable {
    var courier: String
    var courierName: String
    var status: String
    var targetMachine: String
    var updatedAt: Date?
    var events: [TrackingEvent]

    /// Odpowiedź `{ ok, courier, sync, tracking: {...} }`; `nil` gdy brak danych przewoźnika.
    init?(response: JSON) {
        let t = response["tracking"]
        guard t.isObject else { return nil }
        courier = response["courier"].str
        courierName = t["courierName"].str
        status = t["status"].str
        targetMachine = t["targetMachineId"].str
        updatedAt = t["updatedAt"].date
        events = t["events"].array.map { e in
            let raw = e.any("datetime", "eventTime").str
            return TrackingEvent(when: JSONDate.parse(raw), whenRaw: raw, text: e.any("statusDesc", "status").str)
        }
    }

    var title: String {
        if courier == "basecourier" { return courierName.isEmpty ? "Base Courier" : courierName }
        return "InPost"
    }
}

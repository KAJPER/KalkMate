import Foundation

/// Żądania sekcji „Sprzedaż”.
///
/// - W trybie demo (`-demo`) odpowiada `DemoSales` (stan w pamięci, akcje działają),
///   bez zmian w `Demo.swift` — `DemoBackend` nie zna tych tras.
/// - `PUT` (cena w sklepie: `PUT /api/admin/shop/price`) — `APIClient` ma tylko
///   GET/POST/PATCH/DELETE, więc wysyłamy je tutaj z tym samym ciasteczkiem sesji
///   (Keychain `admin_session@<serwer>`), błędami po polsku i wylogowaniem przy 401.
extension APIClient {
    func sales(_ method: String, _ path: String, _ body: JSON? = nil) async throws -> JSON {
        if isDemo {
            try? await Task.sleep(for: .milliseconds(150))
            let (status, json) = DemoSales.shared.respond(method: method, path: path, body: body)
            guard (200..<300).contains(status) else {
                throw APIError.http(status: status, message: json["error"].str)
            }
            return json
        }
        switch method {
        case "GET": return try await get(path)
        case "POST": return try await post(path, body ?? .object([:]))
        case "PATCH": return try await patch(path, body ?? .object([:]))
        case "DELETE": return try await delete(path, body)
        case "PUT": return try await salesPut(path, body ?? .object([:]))
        default: throw APIError.message("Nieobsługiwana metoda \(method)")
        }
    }

    func sales<T: JSONModel>(_ path: String, as type: T.Type = T.self) async throws -> T {
        T(json: try await sales("GET", path))
    }

    private func salesPut(_ path: String, _ body: JSON) async throws -> JSON {
        guard let url = url(path) else { throw APIError.message("Nieprawidłowy adres serwera") }
        guard let session = Keychain.get("\(Self.sessionCookie)@\(baseURL)") else {
            await logout()
            throw APIError.unauthorized
        }
        var req = URLRequest(url: url)
        req.httpMethod = "PUT"
        req.timeoutInterval = 60
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("KalkMate-Admin-iOS/\(AppInfo.version)", forHTTPHeaderField: "User-Agent")
        req.setValue("\(Self.sessionCookie)=\(session)", forHTTPHeaderField: "Cookie")
        req.httpBody = try JSONEncoder().encode(body)

        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCache = nil
        let urlSession = URLSession(configuration: config, delegate: SameHostRedirects(), delegateQueue: nil)
        defer { urlSession.finishTasksAndInvalidate() }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await urlSession.data(for: req)
        } catch let e as URLError where e.code == .cancelled {
            throw CancellationError()
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            throw APIError.network(APIError.shortNetworkError(error))
        }
        guard let http = response as? HTTPURLResponse else { throw APIError.network("brak odpowiedzi HTTP") }
        if http.statusCode == 401 {
            await logout()
            throw APIError.unauthorized
        }
        guard (200..<300).contains(http.statusCode) else {
            throw APIError.http(status: http.statusCode, message: (try? JSON.parse(data))?["error"].string ?? "")
        }
        return try JSON.parse(data)
    }
}

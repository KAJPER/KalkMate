import CryptoKit
import Foundation
import KMDemo
import KMProto
import Observation

/// Aktualizacja firmware przez telefon (rozdz. 11).
///
/// 1. `fw.ticket` — kalkulator pobiera bilet z serwera (Wi-Fi albo tunel), kanał wg `otaBeta`.
/// 2. Pobranie `url` w tle (`URLSessionConfiguration.background`, wznawianie z `Range`/`If-Range`
///    przez resumeData), kontrola `size` i SHA-256 (tylko integralność — weryfikuje kalkulator).
/// 3. `ota.prepare` (potwierdzenie na OLED) → strumień DATA z postępem → `ota.commit` → restart.
/// 4. Po zerwaniu łącza: po ponownym połączeniu (`hello.state == "ota"`) `ota.prepare` z tym samym
///    `sha256` → kalkulator zwraca `offset`, wysyłamy resztę.
/// Plik leży w Application Support (bez kopii zapasowej) i jest kasowany po instalacji albo po 7 dniach.
@MainActor
@Observable
final class FirmwareUpdater {
    enum Phase: Equatable {
        case idle
        case checking
        case upToDate(String)
        case available(FirmwareTicket)
        case downloading(Double)
        case downloadPaused(String)
        case ready(FirmwareTicket)
        case confirming
        case uploading(Double)
        case interrupted
        case verifying
        case rebooting(String)
        case done(String)
        case failed(String)
    }

    private struct Stored: Codable {
        var ticket: FirmwareTicket
        var file: String
        var downloadedAt: Date
    }

    static let maxAge: TimeInterval = 7 * 24 * 3600

    private(set) var phase: Phase = .idle

    /// Tryb demo (zrzuty ekranu): pokaż wybrany etap bez faktycznej instalacji.
    func demoShow(_ p: Phase) {
        guard demo else { return }
        phase = p
    }
    private(set) var ticket: FirmwareTicket?
    var demo = false
    private var downloader: FirmwareDownloader?
    private var uploadingChan: (UInt16, UInt16)?

    private var dir: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("Firmware", isDirectory: true)
    }

    private var metaURL: URL { dir.appendingPathComponent("ticket.json") }

    init() {
        cleanup()
        if let s = loadStored(), FileManager.default.fileExists(atPath: dir.appendingPathComponent(s.file).path) {
            ticket = s.ticket
            phase = .ready(s.ticket)
        }
    }

    // MARK: Pliki

    private func loadStored() -> Stored? {
        guard let d = try? Data(contentsOf: metaURL) else { return nil }
        return try? JSONDecoder().decode(Stored.self, from: d)
    }

    /// Usuwa plik po 7 dniach (polityka prywatności, 11.2).
    func cleanup() {
        guard let s = loadStored() else { return }
        if Date().timeIntervalSince(s.downloadedAt) > FirmwareUpdater.maxAge { deleteFiles() }
    }

    func deleteFiles() {
        try? FileManager.default.removeItem(at: dir)
        FirmwareDownloader.clearResumeData()
        if case .ready = phase { phase = .idle }
    }

    private func prepareDir() throws {
        var d = dir
        try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        var rv = URLResourceValues()
        rv.isExcludedFromBackup = true
        try d.setResourceValues(rv)
    }

    private func store(data: Data? = nil, moving src: URL? = nil, ticket t: FirmwareTicket) throws {
        try prepareDir()
        let name = "v\(t.version).bin"
        let dst = dir.appendingPathComponent(name)
        try? FileManager.default.removeItem(at: dst)
        if let src { try FileManager.default.moveItem(at: src, to: dst) } else { try data?.write(to: dst) }
        let s = Stored(ticket: t, file: name, downloadedAt: Date())
        try JSONEncoder().encode(s).write(to: metaURL)
    }

    private func fileData() -> Data? {
        guard let s = loadStored() else { return nil }
        return try? Data(contentsOf: dir.appendingPathComponent(s.file))
    }

    // MARK: 1. Bilet

    func check(_ session: KMSession) async {
        phase = .checking
        do {
            let t = try await session.call(FirmwareTicket.self, "fw.ticket")
            ticket = t
            if let s = loadStored(), s.ticket.sha256 == t.sha256, fileData() != nil {
                phase = .ready(s.ticket)
            } else if t.newer ?? (t.version != session.hello?.fw) {
                phase = .available(t)
            } else {
                phase = .upToDate(t.version)
            }
        } catch {
            phase = .failed(ErrorText.describe(error))
        }
    }

    // MARK: 2. Pobranie

    func download() {
        guard let t = ticket else { return }
        phase = .downloading(0)
        if demo {
            Task { @MainActor in
                for i in 1...20 {
                    try? await Task.sleep(nanoseconds: 90_000_000)
                    phase = .downloading(Double(i) / 20)
                }
                finishDownload(data: DemoFirmware.image(version: t.version), ticket: t, serverSha: nil)
            }
            return
        }
        guard let url = URL(string: t.url), url.scheme == "https" else {
            phase = .failed(L("Nieprawidłowy adres pobierania."))
            return
        }
        let d = FirmwareDownloader.shared
        downloader = d
        d.onProgress = { [weak self] p in self?.phase = .downloading(p) }
        d.onFinished = { [weak self] result in
            guard let self else { return }
            switch result {
            case .success(let (file, sha)):
                self.finishDownload(file: file, ticket: t, serverSha: sha)
            case .failure(let e):
                self.phase = .downloadPaused(ErrorText.describe(e))
            }
        }
        d.start(url: url)
    }

    private func finishDownload(data: Data? = nil, file: URL? = nil, ticket t: FirmwareTicket, serverSha: String?) {
        guard let bytes = data ?? file.flatMap({ try? Data(contentsOf: $0, options: .mappedIfSafe) }) else {
            phase = .failed(L("Nie udało się odczytać pobranego pliku."))
            return
        }
        let sha = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
        if let serverSha, serverSha.lowercased() != t.sha256.lowercased() {
            phase = .failed(L("Serwer zwrócił inny plik niż w bilecie. Spróbuj ponownie."))
            return
        }
        guard bytes.count == t.size, sha == t.sha256.lowercased() else {
            FirmwareDownloader.clearResumeData()
            phase = .failed(L("Plik uszkodzony (rozmiar lub SHA-256 się nie zgadza). Pobierz ponownie."))
            return
        }
        do {
            try store(data: file == nil ? bytes : nil, moving: file, ticket: t)
            phase = .ready(t)
        } catch {
            phase = .failed(ErrorText.describe(error))
        }
    }

    // MARK: 3. Instalacja

    func install(_ session: KMSession) async {
        guard let s = loadStored(), let data = fileData() else {
            phase = .failed(L("Brak pobranego pliku."))
            return
        }
        let t = s.ticket
        phase = .confirming
        do {
            let prep = try await session.call(OtaPrepareResponse.self, "ota.prepare", [
                "version": .string(t.version), "size": .num(t.size), "sha256": .string(t.sha256),
                "sig": .string(t.sig), "channel": .string(t.channel), "downgrade": .bool(t.downgrade),
            ])
            phase = .uploading(Double(prep.offset) / Double(max(1, data.count)))
            uploadingChan = (UInt16(prep.chan), UInt16(prep.gen))
            try await session.upload(chan: UInt16(prep.chan), gen: UInt16(prep.gen), offset: prep.offset,
                                     window: prep.window ?? 16384, block: prep.block ?? 4096, data: data) { [weak self] n in
                self?.phase = .uploading(Double(n) / Double(max(1, data.count)))
            }
            uploadingChan = nil
            phase = .verifying
            _ = try await session.call("ota.commit")
            phase = .rebooting(t.version)
            // Plik nie jest już potrzebny (polityka prywatności: kasowany po instalacji).
            deleteFiles()
            ticket = t
        } catch KMError.disconnected {
            uploadingChan = nil
            phase = .interrupted
        } catch {
            uploadingChan = nil
            phase = .failed(ErrorText.describe(error))
        }
    }

    func cancel(_ session: KMSession?) async {
        if let (c, g) = uploadingChan { session?.cancelUpload(chan: c, gen: g) }
        uploadingChan = nil
        _ = try? await session?.call("ota.abort")
        phase = ticket.map { .ready($0) } ?? .idle
        if loadStored() == nil { phase = .idle }
    }

    /// Po ponownym połączeniu: wznowienie przerwanej instalacji albo potwierdzenie nowej wersji.
    func didConnect(hello: HelloResponse, session: KMSession) async {
        switch phase {
        case .rebooting(let v):
            if hello.fw == v {
                phase = .done(v)
                // Wymusza HTTPS 200 z api.kalkmate.pl → otaConfirmServerOk() (11.5).
                _ = try? await session.call("account.refresh")
            }
        case .interrupted, .uploading:
            if hello.state == "ota", !session.locked {
                if let st = try? await session.call(OtaStatus.self, "ota.status"), st.state == "waiting" {
                    await install(session)
                }
            } else if hello.state != "ota" {
                phase = loadStored().map { .ready($0.ticket) } ?? .idle
            }
        default: break
        }
    }

    /// Ustawienie fazy z zewnątrz (zrzuty ekranu demo).
    func setPhaseForDemo(_ p: Phase, ticket t: FirmwareTicket?) {
        phase = p
        ticket = t
    }
}

/// Pobieranie w tle. Jedna sesja URLSession na proces (identyfikator background).
final class FirmwareDownloader: NSObject, URLSessionDownloadDelegate, @unchecked Sendable {
    static let shared = FirmwareDownloader()
    static let identifier = "pl.kalkmate.app.firmware"
    /// Wywoływany przez AppDelegate (`handleEventsForBackgroundURLSession`).
    var backgroundCompletion: (() -> Void)?

    @MainActor var onProgress: ((Double) -> Void)?
    @MainActor var onFinished: ((Result<(URL, String?), Error>) -> Void)?

    private lazy var session: URLSession = {
        let cfg = URLSessionConfiguration.background(withIdentifier: FirmwareDownloader.identifier)
        cfg.isDiscretionary = false
        cfg.sessionSendsLaunchEvents = true
        cfg.urlCache = nil
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: cfg, delegate: self, delegateQueue: .main)
    }()

    private static var resumeURL: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Firmware", isDirectory: true).appendingPathComponent("resume.data")
    }

    static func clearResumeData() { try? FileManager.default.removeItem(at: resumeURL) }

    func start(url: URL) {
        // Wznowienie (Range/If-Range) z poprzedniej przerwanej próby tego samego pliku.
        if let resume = try? Data(contentsOf: FirmwareDownloader.resumeURL) {
            session.downloadTask(withResumeData: resume).resume()
        } else {
            session.downloadTask(with: url).resume()
        }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64,
                    totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        let p = totalBytesExpectedToWrite > 0 ? Double(totalBytesWritten) / Double(totalBytesExpectedToWrite) : 0
        MainActor.assumeIsolated { onProgress?(p) }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        // Plik tymczasowy znika po powrocie z tej metody — przenieś od razu.
        let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".bin")
        let http = downloadTask.response as? HTTPURLResponse
        let ok = (200...299).contains(http?.statusCode ?? 0)
        let moved = ok && (try? FileManager.default.moveItem(at: location, to: tmp)) != nil
        let sha = http?.value(forHTTPHeaderField: "X-Fw-Sha256")
        FirmwareDownloader.clearResumeData()
        MainActor.assumeIsolated {
            if moved {
                onFinished?(.success((tmp, sha)))
            } else {
                let code = http?.statusCode ?? 0
                onFinished?(.failure(NSError(domain: "KalkMate", code: code, userInfo: [
                    NSLocalizedDescriptionKey: code == 403 || code == 410
                        ? L("Bilet pobrania wygasł — sprawdź aktualizacje ponownie.")
                        : L("Błąd serwera przy pobieraniu (HTTP %d).", code),
                ])))
            }
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let error else { return }
        if let resume = (error as NSError).userInfo[NSURLSessionDownloadTaskResumeData] as? Data {
            try? FileManager.default.createDirectory(at: FirmwareDownloader.resumeURL.deletingLastPathComponent(),
                                                     withIntermediateDirectories: true)
            try? resume.write(to: FirmwareDownloader.resumeURL)
        }
        MainActor.assumeIsolated { onFinished?(.failure(error)) }
    }

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        MainActor.assumeIsolated {
            backgroundCompletion?()
            backgroundCompletion = nil
        }
    }
}

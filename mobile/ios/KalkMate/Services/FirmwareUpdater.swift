import CryptoKit
import Foundation
import KMDemo
import KMProto
import Observation

// podpis sprawdza kalkulator, tu tylko rozmiar i SHA-256
// po zerwaniu ota.prepare z tym samym sha256 zwraca offset i wysyłamy resztę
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

    func demoShow(_ p: Phase) {
        guard demo else { return }
        phase = p
    }
    private(set) var ticket: FirmwareTicket?
    var demo = false
    private var uploadingChan: (UInt16, UInt16)?

    private var dir: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("Firmware", isDirectory: true)
    }

    private var metaURL: URL { dir.appendingPathComponent("ticket.json") }
    private var pendingURL: URL { dir.appendingPathComponent("pending.json") }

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

    // 7 dni obiecuje polityka prywatności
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

    // MARK: Bilet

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

    // MARK: Pobranie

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
        try? prepareDir()
        try? JSONEncoder().encode(t).write(to: pendingURL)
        listen(for: t)
        FirmwareDownloader.shared.start(url: url, sha: t.sha256)
    }

    private func listen(for t: FirmwareTicket) {
        let d = FirmwareDownloader.shared
        d.expectedSha = t.sha256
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
    }

    // iOS mógł zabić aplikację w trakcie pobierania i dokończyć je bez niej
    func restorePendingDownload() {
        guard let d = try? Data(contentsOf: pendingURL),
              let t = try? JSONDecoder().decode(FirmwareTicket.self, from: d) else { return }
        ticket = t
        if FileManager.default.fileExists(atPath: FirmwareDownloader.orphanURL.path) {
            finishDownload(file: FirmwareDownloader.orphanURL, ticket: t, serverSha: nil)
            return
        }
        listen(for: t)
        Task {
            guard await FirmwareDownloader.shared.isRunning(sha: t.sha256) else { return }
            if case .idle = phase { phase = .downloading(0) }
        }
    }

    private func finishDownload(data: Data? = nil, file: URL? = nil, ticket t: FirmwareTicket, serverSha: String?) {
        try? FileManager.default.removeItem(at: pendingURL)
        defer { if let file { try? FileManager.default.removeItem(at: file) } }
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

    // MARK: Instalacja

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
            guard let chan = UInt16(exactly: prep.chan), let gen = UInt16(exactly: prep.gen),
                  (0...data.count).contains(prep.offset) else { throw KMError.invalidResponse("ota.prepare") }
            phase = .uploading(Double(prep.offset) / Double(max(1, data.count)))
            uploadingChan = (chan, gen)
            try await session.upload(chan: chan, gen: gen, offset: prep.offset,
                                     window: prep.window ?? 16384, block: prep.block ?? 4096, data: data) { [weak self] n in
                self?.phase = .uploading(Double(n) / Double(max(1, data.count)))
            }
            uploadingChan = nil
            phase = .verifying
            _ = try await session.call("ota.commit")
            phase = .rebooting(t.version)
            // polityka prywatności: plik znika po instalacji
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

    func didConnect(hello: HelloResponse, session: KMSession) async {
        switch phase {
        case .rebooting(let v):
            if hello.fw == v {
                phase = .done(v)
                // wymusza HTTPS 200 z api.kalkmate.pl, po nim kalkulator potwierdza nowy firmware
                _ = try? await session.call("account.refresh")
            }
        case .interrupted, .uploading:
            if hello.state != "ota" { phase = loadStored().map { .ready($0.ticket) } ?? .idle }
        default: break
        }
    }

    // po każdym połączeniu kalkulator jest zablokowany, więc wznowić można dopiero po kodzie AI
    func didUnlock(_ session: KMSession) async {
        guard case .interrupted = phase,
              let st = try? await session.call(OtaStatus.self, "ota.status"), case .interrupted = phase else { return }
        if st.state == "waiting" {
            await install(session)
        } else {
            phase = loadStored().map { .ready($0.ticket) } ?? .idle
        }
    }

    func setPhaseForDemo(_ p: Phase, ticket t: FirmwareTicket?) {
        phase = p
        ticket = t
    }
}

// jedna sesja na proces, bo identyfikator background nie może się powtórzyć
final class FirmwareDownloader: NSObject, URLSessionDownloadDelegate, @unchecked Sendable {
    static let shared = FirmwareDownloader()
    static let identifier = "pl.kalkmate.app.firmware"
    private var backgroundCompletion: (() -> Void)?

    // SHA-256 pliku, na który czeka FirmwareUpdater; trzymany też w taskDescription
    @MainActor var expectedSha: String?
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

    private struct Resume: Codable {
        var sha: String
        var data: Data
    }

    private static var dir: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Firmware", isDirectory: true)
    }

    private static var resumeURL: URL { dir.appendingPathComponent("resume.json") }
    // plik pobrany, gdy nie było jeszcze komu go oddać
    static var orphanURL: URL { dir.appendingPathComponent("pending.bin") }

    static func clearResumeData() { try? FileManager.default.removeItem(at: resumeURL) }

    @MainActor
    func start(url: URL, sha: String) {
        Task { @MainActor in
            let tasks = await session.allTasks
            for t in tasks where t.taskDescription != sha { t.cancel() }
            if tasks.contains(where: { $0.taskDescription == sha && $0.state == .running }) { return }
            let saved = (try? Data(contentsOf: Self.resumeURL)).flatMap { try? JSONDecoder().decode(Resume.self, from: $0) }
            let task: URLSessionDownloadTask
            if let saved, saved.sha == sha {
                task = session.downloadTask(withResumeData: saved.data)
            } else {
                Self.clearResumeData()
                task = session.downloadTask(with: url)
            }
            task.taskDescription = sha
            task.resume()
        }
    }

    @MainActor
    func isRunning(sha: String) async -> Bool {
        await session.allTasks.contains { $0.taskDescription == sha && $0.state == .running }
    }

    // sesję trzeba odtworzyć, inaczej iOS nie odda zdarzeń po ponownym uruchomieniu
    func handleBackgroundEvents(_ completion: @escaping () -> Void) {
        backgroundCompletion = completion
        _ = session
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64,
                    totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        let p = totalBytesExpectedToWrite > 0 ? Double(totalBytesWritten) / Double(totalBytesExpectedToWrite) : 0
        MainActor.assumeIsolated { if downloadTask.taskDescription == expectedSha { onProgress?(p) } }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        let wanted = MainActor.assumeIsolated { expectedSha }
        if let wanted, wanted != downloadTask.taskDescription { return }
        // plik tymczasowy znika po wyjściu z tej metody
        let tmp = wanted == nil ? Self.orphanURL
            : FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".bin")
        try? FileManager.default.removeItem(at: tmp)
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
        guard let error, let sha = task.taskDescription else { return }
        let wanted = MainActor.assumeIsolated { expectedSha }
        if let wanted, wanted != sha { return }
        if let data = (error as NSError).userInfo[NSURLSessionDownloadTaskResumeData] as? Data {
            try? FileManager.default.createDirectory(at: Self.dir, withIntermediateDirectories: true)
            try? JSONEncoder().encode(Resume(sha: sha, data: data)).write(to: Self.resumeURL)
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

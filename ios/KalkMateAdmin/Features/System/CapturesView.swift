import SwiftUI
import UIKit

/// Zdjęcia zadań zrobione kalkulatorami (galeria) — filtr po urządzeniu, podgląd,
/// udostępnianie / zapis. API: `GET /api/admin/captures?device=&limit=&before=`,
/// `GET /api/admin/captures/{filename}` (JPEG). Serwer nie ma endpointu usuwania
/// pojedynczego zdjęcia (stare kasuje sam po okresie retencji).
struct CapturesView: View {
    @Environment(APIClient.self) private var api

    /// Filtr startowy (np. z ekranu urządzenia).
    var device: String = ""

    private static let pageSize = 60

    @State private var filter = ""
    @State private var items: [SysCapture] = []
    @State private var page: SysCapturePage?
    @State private var nextBefore: String?
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var opened: SysCapture?
    @State private var images = CaptureImageCache()
    @State private var didInit = false

    private let columns = [GridItem(.adaptive(minimum: 104), spacing: 6)]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if let p = page {
                    TileGrid {
                        StatTile(title: filter.isEmpty ? "Zdjęcia" : "Zdjęcia urządzenia",
                                 value: Fmt.int(p.filtered), subtitle: filter.isEmpty ? "" : "wszystkich: \(Fmt.int(p.total))",
                                 symbol: "photo.on.rectangle")
                        StatTile(title: "Rozmiar", value: SysFmt.kb(p.totalSizeKB),
                                 subtitle: "urządzeń: \(Fmt.int(p.uniqueDevices))", symbol: "internaldrive")
                    }
                }
                if let error {
                    ErrorBanner(message: error) { Task { await load(reset: true) } }
                }
                if items.isEmpty {
                    if loading || !loadedOnce {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding(.top, 40)
                    } else if error == nil {
                        ContentUnavailableView("Brak zdjęć", systemImage: "camera",
                                               description: Text(filter.isEmpty ? "Kalkulatory nie przesłały jeszcze zdjęć." : "To urządzenie nie przesłało zdjęć."))
                    }
                }
                LazyVGrid(columns: columns, spacing: 6) {
                    ForEach(items) { item in
                        Button { opened = item } label: {
                            CaptureThumb(item: item, cache: images, showDevice: filter.isEmpty)
                        }
                        .buttonStyle(.plain)
                        .onAppear {
                            if item.id == items.last?.id && nextBefore != nil && !loading {
                                Task { await load(reset: false) }
                            }
                        }
                    }
                }
                if loading && !items.isEmpty {
                    HStack { Spacer(); ProgressView(); Spacer() }
                }
            }
            .padding()
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Zdjęcia z kalkulatorów")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) { deviceMenu }
        }
        .refreshable { await load(reset: true) }
        .task {
            if !didInit {
                didInit = true
                filter = device.uppercased()
                images.api = api
            }
            await load(reset: true)
        }
        .onChange(of: filter) { _, _ in Task { await load(reset: true) } }
        .fullScreenCover(item: $opened) { item in
            CaptureViewer(item: item, cache: images, all: items)
        }
        .onAppear {
            if AdminSection.captures.demoSubscreen == "podglad", opened == nil {
                Task {
                    try? await Task.sleep(for: .milliseconds(900))
                    opened = items.first
                }
            }
        }
    }

    private var deviceMenu: some View {
        Menu {
            Picker("Urządzenie", selection: $filter) {
                Text("Wszystkie urządzenia").tag("")
                if !filter.isEmpty && !(page?.byDevice.contains { $0.deviceId.uppercased() == filter } ?? false) {
                    Text(SysFmt.mac(filter)).tag(filter)
                }
                ForEach(page?.byDevice ?? [], id: \.deviceId) { d in
                    Text("\(SysFmt.mac(d.deviceId)) (\(d.count))").tag(d.deviceId.uppercased())
                }
            }
        } label: {
            Label("Urządzenie", systemImage: filter.isEmpty ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill")
        }
    }

    private func load(reset: Bool) async {
        if loading && !reset { return }
        loading = true
        defer { loading = false }
        var path = "/api/admin/captures?limit=\(Self.pageSize)"
        if !filter.isEmpty { path += "&device=\(enc(filter))" }
        if !reset, let b = nextBefore { path += "&before=\(enc(b))" }
        let requested = filter
        do {
            let p = try await api.get(path, as: SysCapturePage.self)
            guard requested == filter else { return }
            if reset || page == nil {
                // Statystyki (byDevice) z pierwszej strony.
                page = p
                items = p.items
            } else {
                items += p.items.filter { n in !items.contains { $0.id == n.id } }
            }
            nextBefore = p.hasMore ? p.nextBefore : nil
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
        loadedOnce = true
    }
}

/// Pamięć podręczna miniatur/zdjęć (JPEG z serwera) na czas ekranu.
@MainActor
@Observable
final class CaptureImageCache {
    @ObservationIgnored var api: APIClient?
    private(set) var images: [String: UIImage] = [:]
    private(set) var failed: Set<String> = []
    @ObservationIgnored private var inflight: Set<String> = []

    func load(_ item: SysCapture) async {
        guard let api, images[item.id] == nil, !inflight.contains(item.id) else { return }
        inflight.insert(item.id)
        defer { inflight.remove(item.id) }
        do {
            let data = try await api.download(item.imagePath)
            if let img = UIImage(data: data) {
                images[item.id] = img
            } else {
                failed.insert(item.id)
            }
        } catch {
            failed.insert(item.id)
        }
    }
}

private struct CaptureThumb: View {
    let item: SysCapture
    let cache: CaptureImageCache
    let showDevice: Bool

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Color(.secondarySystemGroupedBackground)
            if let img = cache.images[item.id] {
                Image(uiImage: img).resizable().scaledToFill()
            } else if cache.failed.contains(item.id) {
                Image(systemName: "photo.badge.exclamationmark").foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            VStack(alignment: .leading, spacing: 0) {
                Text(Fmt.shortDateTime(item.timestamp))
                if showDevice { Text(String(item.deviceId.suffix(4))).monospaced() }
            }
            .font(.caption2.weight(.semibold))
            .foregroundStyle(.white)
            .padding(4)
            .background(.black.opacity(0.55), in: RoundedRectangle(cornerRadius: 4))
            .padding(4)
        }
        .aspectRatio(4 / 3, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .task { await cache.load(item) }
        .accessibilityLabel("Zdjęcie z \(Fmt.dateTime(item.timestamp)), urządzenie \(item.deviceId)")
    }
}

/// Pełny ekran: przesuwanie między zdjęciami, powiększanie, udostępnianie.
private struct CaptureViewer: View {
    let item: SysCapture
    let cache: CaptureImageCache
    let all: [SysCapture]

    @Environment(\.dismiss) private var dismiss
    @State private var current: String = ""

    var body: some View {
        NavigationStack {
            TabView(selection: $current) {
                ForEach(all) { c in
                    CaptureZoomImage(image: cache.images[c.id])
                        .task { await cache.load(c) }
                        .tag(c.id)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .background(Color.black)
            .ignoresSafeArea(edges: .bottom)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zamknij") { dismiss() } }
                ToolbarItem(placement: .principal) {
                    if let c = all.first(where: { $0.id == current }) {
                        VStack(spacing: 0) {
                            Text(Fmt.dateTime(c.timestamp)).font(.subheadline.weight(.semibold))
                            Text("\(SysFmt.mac(c.deviceId)) · \(SysFmt.kb(c.sizeKB))").font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                }
                ToolbarItem(placement: .primaryAction) {
                    if let img = cache.images[current] {
                        ShareLink(item: Image(uiImage: img), preview: SharePreview(current, image: Image(uiImage: img))) {
                            Label("Udostępnij", systemImage: "square.and.arrow.up")
                        }
                    }
                }
            }
        }
        .environment(\.colorScheme, .dark)
        .onAppear { current = item.id }
    }
}

private struct CaptureZoomImage: View {
    let image: UIImage?
    @State private var scale: CGFloat = 1
    @GestureState private var pinch: CGFloat = 1

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .scaleEffect(scale * pinch)
                    .gesture(
                        MagnificationGesture()
                            .updating($pinch) { v, s, _ in s = v }
                            .onEnded { v in scale = min(5, max(1, scale * v)) }
                    )
                    .onTapGesture(count: 2) { withAnimation { scale = scale > 1 ? 1 : 2.5 } }
            } else {
                ProgressView().tint(.white)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

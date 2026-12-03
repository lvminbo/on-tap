import AppKit
import WebKit
import UniformTypeIdentifiers

final class LibraryPanel: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

final class PanelApp: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply, WKURLSchemeHandler {
    private var panel: LibraryPanel!
    private var web: WKWebView!
    private var webRoot: URL!
    private var loaded = false
    private var requested: LaunchRequest?
    private var previousApp: NSRunningApplication?
    private var panelOpen = false
    private var panelWasShown = false
    private var resumeDraftOnSearch = false
    private var showingModal = false
    private var outsideClickMonitor: Any?
    private var copyToast: NSPanel?
    private var drafts: [UUID: PendingImage] = [:]

    private var language: String {
        Locale.preferredLanguages.first?.lowercased().hasPrefix("zh") == true ? "zh" : "en"
    }
    private lazy var store = LibraryStore(folder: {
        if let testFolder = ProcessInfo.processInfo.environment["QUICK_INFO_LIBRARY_DATA_DIR"], !testFolder.isEmpty {
            return URL(fileURLWithPath: testFolder, isDirectory: true)
        }
        // Keep using the catalog from releases named Quick Info Library.
        return FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Quick Info Library", isDirectory: true)
    }())

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        installEditMenu()
        guard let resources = Bundle.main.resourceURL else { NSApp.terminate(nil); return }
        webRoot = resources.appendingPathComponent("web", isDirectory: true)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.setURLSchemeHandler(self, forURLScheme: "qil-image")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "quickInfo")
        let initialFrame = NSRect(x: 0, y: 0, width: 710, height: 380)
        web = WKWebView(frame: initialFrame, configuration: config)
        web.navigationDelegate = self

        panel = LibraryPanel(
            contentRect: initialFrame,
            styleMask: [.titled, .fullSizeContentView, .closable],
            backing: .buffered,
            defer: false
        )
        panel.title = localized("On Tap", "轻记")
        panel.delegate = self
        panel.titleVisibility = .hidden
        panel.titlebarAppearsTransparent = true
        panel.level = .floating
        panel.isReleasedWhenClosed = false
        panel.standardWindowButton(.closeButton)?.isHidden = true
        panel.standardWindowButton(.miniaturizeButton)?.isHidden = true
        panel.standardWindowButton(.zoomButton)?.isHidden = true
        let container = NSView(frame: initialFrame)
        web.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(web)
        panel.contentView = container
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            web.topAnchor.constraint(equalTo: container.topAnchor),
            web.bottomAnchor.constraint(equalTo: container.bottomAnchor)
        ])
        panel.center()
        web.loadFileURL(webRoot.appendingPathComponent("index.html"), allowingReadAccessTo: webRoot)

        if requested != nil { showPanel() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in
            guard let self, !self.panelWasShown else { return }
            self.accept(LaunchRequest(mode: "search"))
        }
    }

    func application(_ sender: NSApplication, openFiles filenames: [String]) {
        var accepted = false
        for filename in filenames {
            let url = URL(fileURLWithPath: filename)
            if url.pathExtension.lowercased() == "qilrequest" {
                guard let request = try? JSONDecoder().decode(LaunchRequest.self, from: Data(contentsOf: url)),
                      request.version == 1, ["search", "add"].contains(request.mode) else { continue }
                let parent = url.deletingLastPathComponent()
                if url.lastPathComponent == "launch.qilrequest", parent.lastPathComponent.hasPrefix("quick-info-"),
                   parent.deletingLastPathComponent().resolvingSymlinksInPath().path == FileManager.default.temporaryDirectory.resolvingSymlinksInPath().path {
                    try? FileManager.default.removeItem(at: url)
                    _ = rmdir(parent.path)
                }
                accept(request)
                accepted = true
            } else {
                accept(LaunchRequest(mode: "add", path: filename))
                accepted = true
            }
        }
        sender.reply(toOpenOrPrint: accepted ? .success : .failure)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if !hasVisibleWindows { accept(LaunchRequest(mode: "search")) }
        return true
    }

    private func localized(_ english: String, _ chinese: String) -> String {
        language == "zh" ? chinese : english
    }

    private func installEditMenu() {
        let items = NSMenu()
        let edit = NSMenu(title: localized("Edit", "编辑"))
        for (en, zh, selector, key) in [
            ("Undo", "撤销", "undo:", "z"),
            ("Cut", "剪切", "cut:", "x"),
            ("Copy", "复制", "copy:", "c"),
            ("Paste", "粘贴", "paste:", "v"),
            ("Select All", "全选", "selectAll:", "a")
        ] {
            let item = NSMenuItem(title: localized(en, zh), action: NSSelectorFromString(selector), keyEquivalent: key)
            edit.addItem(item)
        }
        let editItem = NSMenuItem()
        editItem.submenu = edit
        items.addItem(editItem)
        NSApp.mainMenu = items
    }

    private func accept(_ request: LaunchRequest) {
        if let origin = request.origin,
           let app = NSRunningApplication.runningApplications(withBundleIdentifier: origin).first,
           app.processIdentifier != ProcessInfo.processInfo.processIdentifier {
            previousApp = app
        } else if let front = NSWorkspace.shared.frontmostApplication,
                  front.processIdentifier != ProcessInfo.processInfo.processIdentifier {
            previousApp = front
        }
        requested = request
        guard panel != nil else { return }
        showPanel()
        deliver()
    }

    private func showPanel() {
        panelWasShown = true
        panelOpen = true
        copyToast?.orderOut(nil)
        copyToast = nil
        switch requested?.appearance {
        case "dark": panel.appearance = NSAppearance(named: .darkAqua)
        case "light": panel.appearance = NSAppearance(named: .aqua)
        default: panel.appearance = nil
        }
        if !panel.isVisible { panel.center() }
        panel.title = localized("On Tap", "轻记")
        NSApp.unhide(nil)
        NSApp.activate()
        panel.orderFrontRegardless()
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(web)
        if outsideClickMonitor == nil {
            outsideClickMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown]) {
                [weak self] _ in self?.dismissUnfocusedPanel()
            }
        }
    }

    func windowDidResignKey(_ notification: Notification) {
        dismissUnfocusedPanel()
    }

    func applicationDidResignActive(_ notification: Notification) {
        dismissUnfocusedPanel()
    }

    private func dismissUnfocusedPanel() {
        guard panelOpen, !showingModal else { return }
        closePanel(restoreFocus: false)
    }

    private func closePanel(restoreFocus: Bool = true, copied: Bool = false) {
        let screen = panel.screen ?? NSScreen.main
        if panelOpen {
            panelOpen = false
            resumeDraftOnSearch = !restoreFocus
            if let outsideClickMonitor {
                NSEvent.removeMonitor(outsideClickMonitor)
                self.outsideClickMonitor = nil
            }
            panel.orderOut(nil)
            if restoreFocus {
                if !copied { NSApp.hide(nil) }
                _ = previousApp?.activate()
            }
            previousApp = nil
        }
        if copied, let screen { showCopyToast(on: screen) }
    }

    private func showCopyToast(on screen: NSScreen) {
        copyToast?.orderOut(nil)
        let visibleFrame = screen.visibleFrame
        let frame = NSRect(x: visibleFrame.midX - 55, y: visibleFrame.minY + 44, width: 110, height: 38)
        let toast = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        toast.level = .floating
        toast.isOpaque = false
        toast.backgroundColor = .clear
        toast.hasShadow = true
        toast.hidesOnDeactivate = false
        toast.ignoresMouseEvents = true
        toast.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        toast.appearance = panel.effectiveAppearance

        let background = NSVisualEffectView(frame: NSRect(origin: .zero, size: frame.size))
        background.material = .popover
        background.blendingMode = .behindWindow
        background.state = .active
        background.wantsLayer = true
        background.layer?.cornerRadius = 12
        background.layer?.masksToBounds = true
        let label = NSTextField(labelWithString: localized("Copied", "已复制"))
        label.font = .systemFont(ofSize: 13, weight: .semibold)
        label.translatesAutoresizingMaskIntoConstraints = false
        background.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: background.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: background.centerYAnchor),
        ])
        toast.contentView = background
        copyToast = toast
        toast.orderFrontRegardless()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self, weak toast] in
            guard let self, let toast, self.copyToast === toast else { return }
            toast.orderOut(nil)
            self.copyToast = nil
        }
    }

    private func runModal(_ action: () -> NSApplication.ModalResponse) -> NSApplication.ModalResponse {
        showingModal = true
        defer { showingModal = false }
        return action()
    }

    private func deliver() {
        guard loaded, let request = requested else { return }
        requested = nil
        var payload: [String: Any] = [
            "mode": request.mode, "language": language,
            "resumeDraft": resumeDraftOnSearch && request.mode == "search",
        ]
        resumeDraftOnSearch = false
        if let text = request.text { payload["text"] = text }
        if let path = request.path {
            do {
                payload["imported"] = try readFile(URL(fileURLWithPath: path))
            } catch {
                payload["importError"] = (error as? LibraryError ?? .cannotRead).rawValue
            }
        }
        Task {
            do {
                _ = try await web.callAsyncJavaScript(
                    "return window.quickInfoReceive(request)",
                    arguments: ["request": payload], in: nil, contentWorld: .page
                )
            } catch {
                NSLog("On Tap could not deliver a window request: %@", error.localizedDescription)
            }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        deliver()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loaded = false
        requested = LaunchRequest(mode: "search")
        webView.loadFileURL(webRoot.appendingPathComponent("index.html"), allowingReadAccessTo: webRoot)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.request.url?.standardizedFileURL == webRoot.appendingPathComponent("index.html").standardizedFileURL {
            decisionHandler(.allow)
        } else {
            if action.navigationType == .linkActivated, let url = action.request.url, LibraryStore.webURL(url.absoluteString) != nil {
                NSWorkspace.shared.open(url)
            }
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "library",
              let id = UUID(uuidString: url.lastPathComponent) else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        do {
            let data = try drafts[id]?.data ?? store.imageData(id)
            let response = URLResponse(url: url, mimeType: "image/png", expectedContentLength: data.count, textEncodingName: nil)
            task.didReceive(response)
            task.didReceive(data)
            task.didFinish()
        } catch {
            task.didFailWithError(URLError(.fileDoesNotExist))
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    func userContentController(
        _ controller: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard message.frameInfo.isMainFrame, let data = message.body as? [String: Any],
              let action = data["action"] as? String else {
            replyHandler(["ok": false, "error": LibraryError.invalidRequest.rawValue], nil)
            return
        }
        do {
            let value = try perform(action, data: data)
            replyHandler(["ok": true, "value": value ?? NSNull()], nil)
        } catch {
            let fallback: LibraryError = ["save", "pin", "delete"].contains(action) ? .cannotSave : .cannotRead
            replyHandler(["ok": false, "error": (error as? LibraryError ?? fallback).rawValue], nil)
        }
    }

    private func perform(_ action: String, data: [String: Any]) throws -> Any? {
        switch action {
        case "load":
            return try object(store.load().entries)
        case "save":
            guard let payload = data["entry"] else { throw LibraryError.invalidEntry }
            let entry = try JSONDecoder().decode(LibraryEntry.self, from: JSONSerialization.data(withJSONObject: payload))
            let attachment = entry.image.flatMap { drafts[$0] }
            do {
                let snapshot = try store.save(entry, attachment: attachment, checkDuplicate: data["checkDuplicate"] as? Bool == true)
                if let attachment { drafts.removeValue(forKey: attachment.id) }
                return try object(snapshot.entries)
            } catch let duplicate as DuplicateLibraryEntry {
                return ["duplicate": try object(duplicate.entry)]
            }
        case "pin":
            guard let pinned = data["pinned"] as? Bool else { throw LibraryError.invalidRequest }
            return try object(store.setPinned(pinned, for: id(data)).entries)
        case "delete":
            return try object(store.remove(id(data)).entries)
        case "discardImage":
            let entryID = try id(data)
            drafts.removeValue(forKey: entryID)
        case "pick":
            return try pickFile(imageOnly: data["imageOnly"] as? Bool == true)
        case "paste":
            return try pasteboardContent()
        case "copy":
            let board = NSPasteboard.general
            if data["previousCopy"] as? Int != board.changeCount { try copy(data, to: board) }
            if data["close"] as? Bool == true {
                DispatchQueue.main.async { [weak self] in self?.closePanel(copied: true) }
            }
            return board.changeCount
        case "open":
            guard let link = data["url"] as? String, let url = LibraryStore.webURL(link) else { throw LibraryError.invalidLink }
            NSWorkspace.shared.open(url)
        case "confirmDelete":
            let alert = NSAlert()
            alert.messageText = localized("Delete this item?", "删除这项资料？")
            if let title = data["title"] as? String { alert.informativeText = title }
            alert.addButton(withTitle: localized("Cancel", "取消"))
            alert.addButton(withTitle: localized("Delete", "删除"))
            return runModal { alert.runModal() } == .alertSecondButtonReturn
        case "resize":
            if let height = data["height"] as? Double { resize(height) }
        case "close":
            DispatchQueue.main.async { [weak self] in self?.closePanel() }
        default:
            throw LibraryError.invalidRequest
        }
        return nil
    }

    private func object<T: Encodable>(_ value: T) throws -> Any {
        try JSONSerialization.jsonObject(with: JSONEncoder().encode(value))
    }

    private func id(_ data: [String: Any]) throws -> UUID {
        guard let text = data["id"] as? String, let value = UUID(uuidString: text) else { throw LibraryError.invalidRequest }
        return value
    }

    private func pickFile(imageOnly: Bool) throws -> [String: Any]? {
        let filter: [UTType] = imageOnly ? [.image] : [
            .image, .commaSeparatedText, .tabSeparatedText, .plainText,
            UTType(filenameExtension: "md") ?? .plainText,
            UTType(filenameExtension: "markdown") ?? .plainText
        ]
        let picker = NSOpenPanel()
        picker.allowedContentTypes = filter
        picker.canChooseDirectories = false
        picker.allowsMultipleSelection = false
        picker.prompt = localized("Choose", "选择")
        picker.title = imageOnly ? localized("Choose image", "选择图片") : localized("Import a file", "导入文件")
        guard runModal({ picker.runModal() }) == .OK, let url = picker.url else { return nil }
        return try readFile(url)
    }

    private func readFile(_ url: URL) throws -> [String: Any] {
        guard url.isFileURL else { throw LibraryError.cannotRead }
        let metadata = try url.resourceValues(forKeys: [.isRegularFileKey, .contentTypeKey])
        guard metadata.isRegularFile == true else { throw LibraryError.cannotRead }
        let type = url.pathExtension.lowercased()
        let name = url.deletingPathExtension().lastPathComponent
        let bytes = try Data(contentsOf: url, options: [.mappedIfSafe])
        if metadata.contentType?.conforms(to: .image) == true {
            return try stage(bytes, name: name)
        }
        let text = String(data: bytes, encoding: .utf8) ?? String(data: bytes, encoding: .utf16)
        guard let text else { throw LibraryError.cannotRead }
        switch type {
        case "md", "markdown":
            return ["type": "markdown", "title": name, "body": text]
        case "csv", "tsv":
            return ["type": "table", "title": name, "body": text]
        default:
            guard metadata.contentType?.conforms(to: .text) == true else { throw LibraryError.cannotRead }
            return ["type": "text", "title": name, "body": text]
        }
    }

    private func stage(_ bytes: Data, name: String) throws -> [String: Any] {
        let image = try LibraryStore.makeImage(bytes, name: name)
        drafts[image.id] = image
        return ["type": "image", "title": name, "image": image.payload]
    }

    private func pasteboardContent() throws -> [String: Any]? {
        let board = NSPasteboard.general
        if let bytes = board.data(forType: .png) ?? board.data(forType: .tiff) {
            return try stage(bytes, name: localized("Clipboard image", "剪贴板图片"))
        }
        if let text = board.string(forType: .string) {
            return ["type": LibraryStore.webURL(text.trimmingCharacters(in: .whitespacesAndNewlines)) == nil ? "text" : "link",
                    "body": text]
        }
        return nil
    }

    private func copy(_ data: [String: Any], to board: NSPasteboard) throws {
        let item = NSPasteboardItem()
        if let image = data["image"] as? String, let imageID = UUID(uuidString: image) {
            let png = try store.imageData(imageID)
            item.setData(png, forType: .png)
            if let tiff = NSBitmapImageRep(data: png)?.tiffRepresentation { item.setData(tiff, forType: .tiff) }
        } else if let text = data["text"] as? String {
            item.setString(text, forType: .string)
            if let html = data["html"] as? String { item.setString(html, forType: .html) }
        } else {
            throw LibraryError.clipboardFailed
        }
        board.clearContents()
        guard board.writeObjects([item]) else { throw LibraryError.clipboardFailed }
    }

    private func resize(_ contentHeight: Double) {
        guard contentHeight.isFinite, let panel else { return }
        let screen = (panel.screen ?? NSScreen.main)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 900, height: 700)
        let height = min(max(220, contentHeight.rounded(.up)), screen.height - 48)
        let width = min(710, screen.width - 40)
        var frame = panel.frameRect(forContentRect: NSRect(x: 0, y: 0, width: width, height: height))
        frame.origin.x = min(max(screen.minX + 10, panel.frame.minX), screen.maxX - frame.width - 10)
        frame.origin.y = max(screen.minY + 10, panel.frame.maxY - frame.height)
        guard abs(frame.height - panel.frame.height) > 1 || abs(frame.width - panel.frame.width) > 1 else { return }
        panel.setFrame(frame, display: true)
    }
}

let app = NSApplication.shared
let delegate = PanelApp()
app.delegate = delegate
app.run()

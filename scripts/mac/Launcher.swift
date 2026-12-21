import AppKit

final class Launcher: NSObject, NSApplicationDelegate {
    let root = Bundle.main.bundleURL.resolvingSymlinksInPath().deletingLastPathComponent()
    let process = Process()
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 410, height: 176),
                          styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
    let status = NSTextField(wrappingLabelWithString: "Starting Qwen and speech recognition on this Mac…")
    let button = NSButton(title: "Open captions", target: nil, action: #selector(showCaptions))
    let url = URL(string: "http://localhost:3031/#phone")!
    var quitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Quit Babelfish", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.addItem(withTitle: "Babelfish", action: nil, keyEquivalent: "").submenu = appMenu
        NSApp.mainMenu = menu
        window.title = "Babelfish"
        window.isReleasedWhenClosed = false
        window.center()
        status.frame = NSRect(x: 24, y: 74, width: 362, height: 80)
        status.font = .systemFont(ofSize: 16)
        button.frame = NSRect(x: 216, y: 22, width: 174, height: 36)
        button.target = self
        button.isEnabled = false
        let quit = NSButton(title: "Quit Babelfish", target: NSApp, action: #selector(NSApplication.terminate(_:)))
        quit.frame = NSRect(x: 16, y: 22, width: 150, height: 36)
        for view in [status, button, quit] { window.contentView?.addSubview(view) }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        do {
            let node = try String(contentsOf: Bundle.main.url(forResource: "NodePath", withExtension: nil)!, encoding: .utf8)
            var env = ProcessInfo.processInfo.environment
            env["PATH"] = node + ":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
            env["PORT"] = "3031"
            env.removeValue(forKey: "LOCAL_ASR_URL")
            env.removeValue(forKey: "LOCAL_LLM_URL")
            process.environment = env
            process.currentDirectoryURL = root
            process.executableURL = URL(fileURLWithPath: "/bin/bash")
            process.arguments = ["scripts/start-local.sh"]
            let log = root.appendingPathComponent(".benchmark/launcher.log")
            try Data().write(to: log)
            let output = try FileHandle(forWritingTo: log)
            process.standardOutput = output
            process.standardError = output
            process.terminationHandler = { _ in
                DispatchQueue.main.async {
                    if self.quitting { NSApp.reply(toApplicationShouldTerminate: true); return }
                    self.button.isEnabled = false
                    self.status.stringValue = "Couldn’t run Babelfish. Check .benchmark/launcher.log in the project folder, then quit and reopen."
                    self.window.makeKeyAndOrderFront(nil)
                }
            }
            try process.run()
            // Only open a browser for the local server started by this launcher.
            Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { timer in
                guard self.process.isRunning else { timer.invalidate(); return }
                let text = (try? String(contentsOf: log, encoding: .utf8)) ?? ""
                if text.contains("Babelfish → http://localhost:3031 (local models)") {
                    timer.invalidate()
                    self.status.stringValue = "Ready for calls. Qwen and speech recognition are running locally. Quit Babelfish to stop them."
                    self.button.isEnabled = true
                    self.showCaptions()
                }
            }
        } catch {
            status.stringValue = "Couldn’t start Babelfish. " + error.localizedDescription
        }
    }

    @objc func showCaptions() {
        if let chrome = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.google.Chrome") {
            NSWorkspace.shared.open([url], withApplicationAt: chrome, configuration: .init()) { _, error in
                if error != nil { NSWorkspace.shared.open(self.url) }
            }
        } else { NSWorkspace.shared.open(url) }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard process.isRunning else { return .terminateNow }
        quitting = true
        process.terminate()
        return .terminateLater
    }
}
let app = NSApplication.shared
let launcher = Launcher()
app.setActivationPolicy(.regular)
app.delegate = launcher
app.run()

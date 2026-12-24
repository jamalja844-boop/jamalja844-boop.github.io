import SwiftUI
import Capacitor
import CoreNFC
import UserNotifications

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        CleanBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class CleanBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CleanNfcPlugin())
    }
}

/// NFC-tags lezen en beschrijven met Core NFC, tags die de iPhone zelf op de achtergrond las doorgeven (Universal Link) en een
/// melding tonen. Zelfde functies als de Android-versie; zie web/src/nfc.ts.
@objc(CleanNfcPlugin)
public class CleanNfcPlugin: CAPPlugin, CAPBridgedPlugin, NFCTagReaderSessionDelegate, NotificationHandlerProtocol {
    public let identifier = "CleanNfcPlugin"
    public let jsName = "CleanNfc"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "notify", returnType: CAPPluginReturnPromise)
    ]

    // alles loopt op de hoofdthread, ook de NFC-sessie
    private var session: NFCTagReaderSession?
    private var writeCall: CAPPluginCall?

    override public func load() {
        bridge?.notificationRouter.localNotificationHandler = self
        NotificationCenter.default.addObserver(self, selector: #selector(linkOpened(_:)), name: .capacitorOpenUniversalLink, object: nil)
    }

    /// De medewerker tikte op de melding van een tag die de iPhone zelf las. Capacitor bewaart de link tot de app is opgestart.
    @objc private func linkOpened(_ note: Notification) {
        guard let info = note.object as? [String: Any], let url = info["url"] as? URL else { return }
        emit(text: url.absoluteString, serial: "", link: true)
    }

    private func emit(text: String, serial: String, link: Bool) {
        notifyListeners("tag", data: ["text": text, "serial": serial, "at": Int(Date().timeIntervalSince1970 * 1000), "link": link],
                        retainUntilConsumed: true)
    }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["state": NFCTagReaderSession.readingAvailable ? "start" : "geen"])
    }

    @objc func scan(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.begin("Houd de bovenkant van uw iPhone tegen de NFC-tag.")
            call.resolve()
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.begin("Houd de bovenkant van uw iPhone stil tegen de NFC-tag om hem te programmeren.")
            guard self.session != nil else {
                call.reject("NFC is niet beschikbaar")
                return
            }
            self.writeCall = call
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.session?.invalidate()
            call.resolve()
        }
    }

    /// NFC staat op een iPhone altijd aan; er is geen instelling voor.
    @objc func openSettings(_ call: CAPPluginCall) {
        call.resolve()
    }

    private func begin(_ message: String) {
        let old = session
        session = nil
        failWrite("geannuleerd")
        old?.invalidate()
        guard NFCTagReaderSession.readingAvailable else { return }
        session = NFCTagReaderSession(pollingOption: [.iso14443, .iso15693], delegate: self, queue: .main)
        session?.alertMessage = message
        session?.begin()
    }

    private func failWrite(_ reason: String) {
        writeCall?.reject(reason)
        writeCall = nil
    }

    public func tagReaderSessionDidBecomeActive(_ session: NFCTagReaderSession) {}

    public func tagReaderSession(_ session: NFCTagReaderSession, didInvalidateWithError error: Error) {
        guard session === self.session else { return }
        self.session = nil
        failWrite("geannuleerd of geen tag gevonden")
    }

    public func tagReaderSession(_ session: NFCTagReaderSession, didDetect tags: [NFCTag]) {
        guard let first = tags.first else { return }
        let tag: NFCNDEFTag
        var serial = ""
        switch first {
        case .miFare(let t):
            tag = t
            serial = t.identifier.map { String(format: "%02x", $0) }.joined()
        case .iso15693(let t): tag = t  // chipnummer staat hier in een andere volgorde dan op Android; daarom weggelaten
        case .iso7816(let t): tag = t
        case .feliCa(let t): tag = t
        @unknown default:
            session.invalidate(errorMessage: "Deze tag wordt niet ondersteund.")
            return
        }
        session.connect(to: first) { [weak self] error in
            guard let self = self else { return }
            if error != nil {
                self.stop(session, "Houd de iPhone langer stil tegen de tag.")
            } else if let call = self.writeCall {
                self.program(tag, serial, call, session)
            } else {
                self.read(tag, serial, session)
            }
        }
    }

    private func read(_ tag: NFCNDEFTag, _ serial: String, _ session: NFCTagReaderSession) {
        tag.readNDEF { [weak self] message, _ in  // een lege tag geeft hier een fout; dan telt het chipnummer
            var text = ""
            for record in message?.records ?? [] where text.isEmpty {
                text = record.wellKnownTypeURIPayload()?.absoluteString ?? record.wellKnownTypeTextPayload().0 ?? ""
            }
            session.alertMessage = "Tag gelezen"
            session.invalidate()
            self?.emit(text: text, serial: serial, link: false)
        }
    }

    private func program(_ tag: NFCNDEFTag, _ serial: String, _ call: CAPPluginCall, _ session: NFCTagReaderSession) {
        // eerst het adres (dat leest een iPhone), daarna de app-aanduiding voor Android
        guard let url = URL(string: call.getString("url") ?? ""), let link = NFCNDEFPayload.wellKnownTypeURIPayload(url: url) else {
            stop(session, "Het adres voor de tag is ongeldig.")
            return
        }
        let app = NFCNDEFPayload(format: .nfcExternal, type: Data("android.com:pkg".utf8), identifier: Data(),
                                 payload: Data("nl.cleanschoonmaakbedrijf.tijdregistratie".utf8))
        let message = NFCNDEFMessage(records: [link, app])
        tag.queryNDEFStatus { [weak self] status, capacity, error in
            guard let self = self else { return }
            if error != nil || status == .notSupported {
                self.stop(session, "Deze tag wordt niet ondersteund. Gebruik NTAG213, 215 of 216.")
            } else if status == .readOnly {
                self.stop(session, "Deze tag is vergrendeld.")
            } else if capacity < message.length {
                self.stop(session, "Deze tag heeft te weinig geheugen. Gebruik NTAG213, 215 of 216.")
            } else {
                tag.writeNDEF(message) { error in
                    if error != nil {
                        self.stop(session, "Schrijven mislukt. Houd de iPhone langer stil tegen de tag.")
                        return
                    }
                    tag.readNDEF { check, _ in
                        guard check?.records.first?.wellKnownTypeURIPayload() == url else {
                            self.stop(session, "De tag is niet goed beschreven. Probeer het opnieuw.")
                            return
                        }
                        self.writeCall = nil
                        call.resolve(["serial": serial])
                        session.alertMessage = "Tag geprogrammeerd"
                        session.invalidate()
                    }
                }
            }
        }
    }

    private func stop(_ session: NFCTagReaderSession, _ reason: String) {
        failWrite(reason)
        session.invalidate(errorMessage: reason)
    }

    @objc func notify(_ call: CAPPluginCall) {
        let content = UNMutableNotificationContent()
        content.title = call.getString("title") ?? ""
        content.body = call.getString("body") ?? ""
        content.sound = .default
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            if granted {
                center.add(UNNotificationRequest(identifier: "registratie", content: content, trigger: nil))
            }
            call.resolve()  // het scherm in de app toont de bevestiging ook
        }
    }

    public func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    public func didReceive(response: UNNotificationResponse) {}
}

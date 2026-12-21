import SwiftUI
import Capacitor
import AVFoundation
import CoreMotion
import CoreLocation

// CLEAN RITTENREGISTRATIE PRO — vervangt het standaard CapacitorView.swift (via CleanSuite_Common/mobile_setup.py)
// zodat de eigen plugin "CleanAuto" zonder wijziging van het Xcode-project wordt meegebouwd en geregistreerd.

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        CleanBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class CleanBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CleanAutoPlugin())
    }
}

/// Auto-herkenning op de iPhone:
/// - audioroute: CarPlay (carAudio) of Bluetooth (A2DP/HFP) verbonden of los. iOS geeft apps geen algemene
///   Bluetooth-verbindingen door; de audioroute is de toegestane manier. De app vergelijkt de naam/uid met de
///   koppelingen die kantoor bij het voertuig heeft ingesteld.
/// - bewegingsactiviteit: Core Motion (in de auto, lopen, rennen, fietsen, stilstaan).
/// - herstart: met locatie "Altijd" vraagt de app iOS om hem opnieuw te starten na een flinke verplaatsing
///   ("significant location change", ± 500 m) als iOS de app op de achtergrond heeft gestopt of na een herstart
///   van de telefoon. Niet als de gebruiker de app zelf heeft weggeveegd (zo werkt iOS). Alleen zolang automatisch
///   registreren aan staat; de blauwe locatie-indicator van iOS blijft zichtbaar.
/// Deze plugin slaat niets op en verstuurt niets; hij geeft alleen gebeurtenissen door aan de app.
@objc(CleanAutoPlugin)
public class CleanAutoPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "CleanAutoPlugin"
    public let jsName = "CleanAuto"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startMonitoring", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopMonitoring", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getConnected", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listPairedDevices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermissions", returnType: CAPPluginReturnPromise),
    ]

    private let motion = CMMotionActivityManager()
    private var monitoring = false
    private var lastRoute: [String: [String: Any]] = [:]
    private var relaunch: CLLocationManager?
    private var relaunchWanted = false

    private func startRelaunch() {
        guard CLLocationManager.significantLocationChangeMonitoringAvailable() else { return }
        relaunchWanted = true
        if relaunch == nil {
            let m = CLLocationManager()
            m.delegate = self
            relaunch = m
        }
        guard let m = relaunch else { return }
        switch m.authorizationStatus {
        case .authorizedAlways:
            m.startMonitoringSignificantLocationChanges()
        case .authorizedWhenInUse:
            m.requestAlwaysAuthorization()  // iOS vraagt één keer of "Altijd" mag; weigeren werkt gewoon door
        default:
            break
        }
    }

    private func stopRelaunch() {
        relaunchWanted = false
        relaunch?.stopMonitoringSignificantLocationChanges()
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if relaunchWanted && manager.authorizationStatus == .authorizedAlways {
            manager.startMonitoringSignificantLocationChanges()
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        // Alleen om de app te laten herstarten; de rit zelf meet de achtergrond-GPS van de app.
        notifyListeners("wake", data: [:])
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { }

    private func carPorts() -> [[String: Any]] {
        let car: Set<AVAudioSession.Port> = [.carAudio, .bluetoothA2DP, .bluetoothHFP, .bluetoothLE]
        return AVAudioSession.sharedInstance().currentRoute.outputs.filter { car.contains($0.portType) }.map { p -> [String: Any] in
            ["id": p.portName, "uid": p.uid, "name": p.portName, "kind": p.portType == .carAudio ? "carplay" : "bluetooth"]
        }
    }

    private func motionState() -> String {
        switch CMMotionActivityManager.authorizationStatus() {
        case .authorized: return "granted"
        case .denied, .restricted: return "denied"
        default: return "prompt"
        }
    }

    @objc override public func checkPermissions(_ call: CAPPluginCall) {
        call.resolve(["bluetooth": "granted", "activity": motionState()])
    }

    @objc override public func requestPermissions(_ call: CAPPluginCall) {
        guard CMMotionActivityManager.isActivityAvailable(), CMMotionActivityManager.authorizationStatus() == .notDetermined else {
            call.resolve(["bluetooth": "granted", "activity": motionState()])
            return
        }
        // De toestemmingsvraag verschijnt bij de eerste opvraag van activiteiten.
        motion.queryActivityStarting(from: Date(timeIntervalSinceNow: -60), to: Date(), to: .main) { [weak self] _, _ in
            call.resolve(["bluetooth": "granted", "activity": self?.motionState() ?? "prompt"])
        }
    }

    @objc func startMonitoring(_ call: CAPPluginCall) {
        stop()
        monitoring = true
        NotificationCenter.default.addObserver(self, selector: #selector(routeChanged(_:)),
                                               name: AVAudioSession.routeChangeNotification, object: nil)
        for p in carPorts() { lastRoute[p["uid"] as? String ?? ""] = p }
        var activity = false
        if CMMotionActivityManager.isActivityAvailable() && CMMotionActivityManager.authorizationStatus() != .denied {
            motion.startActivityUpdates(to: .main) { [weak self] a in
                guard let a = a, a.confidence != .low else { return }
                let kind: String = a.automotive ? "automotive" : a.cycling ? "cycling" : a.running ? "running" : a.walking ? "walking" : a.stationary ? "still" : "unknown"
                self?.notifyListeners("activity", data: ["kind": kind], retainUntilConsumed: true)
            }
            activity = true
        }
        startRelaunch()
        call.resolve(["bluetooth": true, "activity": activity, "relaunch": CLLocationManager.significantLocationChangeMonitoringAvailable()])
    }

    @objc func routeChanged(_ n: Notification) {
        var now: [String: [String: Any]] = [:]
        for p in carPorts() { now[p["uid"] as? String ?? ""] = p }
        for (uid, p) in now where lastRoute[uid] == nil {
            var e = p; e["connected"] = true
            notifyListeners("car", data: e, retainUntilConsumed: true)
        }
        for (uid, p) in lastRoute where now[uid] == nil {
            var e = p; e["connected"] = false
            notifyListeners("car", data: e, retainUntilConsumed: true)
        }
        lastRoute = now
    }

    private func stop() {
        if monitoring {
            NotificationCenter.default.removeObserver(self, name: AVAudioSession.routeChangeNotification, object: nil)
            motion.stopActivityUpdates()
        }
        monitoring = false
        lastRoute = [:]
    }

    @objc func stopMonitoring(_ call: CAPPluginCall) {
        stop()
        stopRelaunch()
        call.resolve()
    }

    @objc func getConnected(_ call: CAPPluginCall) {
        let devices: [[String: Any]] = carPorts().map { p -> [String: Any] in var e = p; e["connected"] = true; return e }
        call.resolve(["devices": devices])
    }

    @objc func listPairedDevices(_ call: CAPPluginCall) {
        // iOS geeft geen lijst met gekoppelde apparaten; alleen de huidige audioroute.
        let devices: [[String: Any]] = carPorts().map { p -> [String: Any] in ["id": p["id"] ?? "", "name": p["name"] ?? ""] }
        call.resolve(["devices": devices])
    }
}

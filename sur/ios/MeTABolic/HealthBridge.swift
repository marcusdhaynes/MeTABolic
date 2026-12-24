import Foundation
import HealthKit
import WebKit

// Native HealthKit bridge for the SUR thin container. Same contract as
// Android (sur/HEALTH-BRIDGE.md): the web bundle calls
// Capacitor.Plugins.Health.* via sur/shared/health-shim.js; this handler
// answers read-only for the nine scopes public/wearables.mjs requests.
// HealthKit never discloses read-permission denial: denied reads simply
// return no samples, which the app already handles gracefully.
final class HealthBridge: NSObject, WKScriptMessageHandler {
    private let store = HKHealthStore()
    weak var webView: WKWebView?

    private static let quantity: [String: (HKQuantityTypeIdentifier, HKUnit, Bool)] = [
        // scope: (type, unit, isSum) — aggregated reads
        "steps": (.stepCount, .count(), true),
        "calories": (.activeEnergyBurned, .kilocalorie(), true),
        "restingHeartRate": (.restingHeartRate, HKUnit.count().unitDivided(by: .minute()), false),
        "weight": (.bodyMass, .gramUnit(with: .kilo), false),
    ]
    private static let rawQuantity: [String: (HKQuantityTypeIdentifier, HKUnit, Double)] = [
        // scope: (type, unit, multiplier to match Android units)
        "heartRateVariability": (.heartRateVariabilitySDNN, .secondUnit(with: .milli), 1),
        "bodyFat": (.bodyFatPercentage, .percent(), 100),
        "oxygenSaturation": (.oxygenSaturation, .percent(), 100),
    ]

    private func readTypes() -> Set<HKObjectType> {
        var types = Set<HKObjectType>()
        for (id, _, _) in Self.quantity.values { types.insert(HKQuantityType(id)) }
        for (id, _, _) in Self.rawQuantity.values { types.insert(HKQuantityType(id)) }
        types.insert(HKCategoryType(.sleepAnalysis))
        types.insert(HKObjectType.workoutType())
        return types
    }

    private static func trusted(_ url: URL?) -> Bool {
        guard let url = url else { return false }
        return url.scheme == "sur" && url.host == "localhost" && url.port == nil &&
            url.user == nil && url.password == nil
    }

    func userContentController(_ controller: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, Self.trusted(message.frameInfo.request.url),
              Self.trusted(webView?.url),
              let body = message.body as? [String: Any],
              let id = body["id"] as? String,
              let method = body["method"] as? String else { return }
        let args = body["args"] as? [String: Any] ?? [:]
        switch method {
        case "isAvailable":
            reply(id, ["available": HKHealthStore.isHealthDataAvailable()])
        case "requestAuthorization", "checkAuthorization":
            let scopes = (args["read"] as? [String]) ?? []
            guard HKHealthStore.isHealthDataAvailable() else {
                reply(id, ["granted": [], "denied": scopes]); return
            }
            // Read-permission status is not disclosable on iOS; after the
            // system sheet, report requested scopes as granted and let
            // empty reads speak for themselves (documented in HEALTH-BRIDGE.md).
            store.requestAuthorization(toShare: [], read: readTypes()) { [weak self] _, _ in
                self?.reply(id, ["granted": scopes, "denied": [String]()])
            }
        case "queryAggregated": aggregated(id, args)
        case "readSamples": samples(id, args)
        case "queryWorkouts": workouts(id, args)
        default: replyError(id, "unknown health method: \(method)")
        }
    }

    private func reply(_ id: String, _ value: [String: Any]) {
        send(id, ["ok": true, "value": value])
    }
    private func replyError(_ id: String, _ error: String) {
        send(id, ["ok": false, "error": error])
    }
    private func send(_ id: String, _ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8),
              let idData = try? JSONSerialization.data(withJSONObject: [id]),
              let idJson = String(data: idData, encoding: .utf8) else { return }
        let quotedId = String(idJson.dropFirst().dropLast())
        let quotedJson = String(data: (try? JSONSerialization.data(
            withJSONObject: [json])) ?? Data(), encoding: .utf8) ?? "\"\""
        let arg = String(quotedJson.dropFirst().dropLast())
        DispatchQueue.main.async { [weak self] in
            guard let view = self?.webView, Self.trusted(view.url) else { return }
            view.evaluateJavaScript(
                "window.__surHealthResolve(\(quotedId),\(arg))", completionHandler: nil)
        }
    }

    private func date(_ args: [String: Any], _ key: String) -> Date? {
        guard let s = args[key] as? String else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.date(from: s) ?? ISO8601DateFormatter().date(from: s)
    }
    private func iso(_ d: Date) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: d)
    }
    private func predicate(_ args: [String: Any]) -> NSPredicate? {
        guard let start = date(args, "startDate"), let end = date(args, "endDate") else { return nil }
        return HKQuery.predicateForSamples(withStart: start, end: end, options: [])
    }

    private func aggregated(_ id: String, _ args: [String: Any]) {
        guard let type = args["dataType"] as? String,
              let (identifier, unit, isSum) = Self.quantity[type],
              let pred = predicate(args), HKHealthStore.isHealthDataAvailable() else {
            reply(id, ["samples": []]); return
        }
        let query = HKStatisticsQuery(
            quantityType: HKQuantityType(identifier), quantitySamplePredicate: pred,
            options: isSum ? .cumulativeSum : .discreteAverage) { [weak self] _, stats, _ in
            guard let self else { return }
            let quantity = isSum ? stats?.sumQuantity() : stats?.averageQuantity()
            guard let value = quantity?.doubleValue(for: unit), value.isFinite, value >= 0 else {
                self.reply(id, ["samples": []]); return
            }
            self.reply(id, ["samples": [[
                "value": value,
                "startDate": args["startDate"] as? String ?? "",
                "endDate": args["endDate"] as? String ?? "",
            ]]])
        }
        store.execute(query)
    }

    private func samples(_ id: String, _ args: [String: Any]) {
        let type = args["dataType"] as? String ?? ""
        let limit = min(max(args["limit"] as? Int ?? 1000, 1), 5000)
        guard let pred = predicate(args), HKHealthStore.isHealthDataAvailable() else {
            reply(id, ["samples": []]); return
        }
        if type == "sleep" {
            let query = HKSampleQuery(
                sampleType: HKCategoryType(.sleepAnalysis), predicate: pred, limit: limit,
                sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]
            ) { [weak self] _, results, _ in
                guard let self else { return }
                let rows: [[String: Any]] = (results as? [HKCategorySample] ?? []).map { s in
                    ["value": s.endDate.timeIntervalSince(s.startDate) / 3600,
                     "sleepState": Self.sleepName(s.value),
                     "startDate": self.iso(s.startDate), "endDate": self.iso(s.endDate)]
                }
                self.reply(id, ["samples": rows])
            }
            store.execute(query); return
        }
        guard let (identifier, unit, multiplier) = Self.rawQuantity[type] else {
            reply(id, ["samples": []]); return
        }
        let query = HKSampleQuery(
            sampleType: HKQuantityType(identifier), predicate: pred, limit: limit,
            sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]
        ) { [weak self] _, results, _ in
            guard let self else { return }
            let rows: [[String: Any]] = (results as? [HKQuantitySample] ?? []).map { s in
                ["value": s.quantity.doubleValue(for: unit) * multiplier,
                 "startDate": self.iso(s.startDate), "endDate": self.iso(s.endDate)]
            }
            self.reply(id, ["samples": rows])
        }
        store.execute(query)
    }

    private static func sleepName(_ value: Int) -> String {
        switch HKCategoryValueSleepAnalysis(rawValue: value) {
        case .inBed: return "inBed"
        case .awake: return "awake"
        case .asleepCore: return "light"
        case .asleepDeep: return "deep"
        case .asleepREM: return "rem"
        case .asleepUnspecified: return "sleeping"
        default: return "unknown"
        }
    }

    private func workouts(_ id: String, _ args: [String: Any]) {
        let limit = min(max(args["limit"] as? Int ?? 1000, 1), 5000)
        guard let pred = predicate(args), HKHealthStore.isHealthDataAvailable() else {
            reply(id, ["workouts": []]); return
        }
        let query = HKSampleQuery(
            sampleType: HKObjectType.workoutType(), predicate: pred, limit: limit,
            sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]
        ) { [weak self] _, results, _ in
            guard let self else { return }
            let rows: [[String: Any]] = (results as? [HKWorkout] ?? []).map { w in
                ["startDate": self.iso(w.startDate), "endDate": self.iso(w.endDate),
                 "workoutType": "\(w.workoutActivityType.rawValue)"]
            }
            self.reply(id, ["workouts": rows])
        }
        store.execute(query)
    }
}

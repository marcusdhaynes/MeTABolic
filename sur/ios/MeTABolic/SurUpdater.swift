// iOS/iPadOS SUR v2: Apple App Review 2.5.2, data-only. Never update executable
// code, HTML, CSS, or native shell. All UI/logic remain in the installed bundle.
// One conservative approved path: explicitly content-classified exercises.json.
import Foundation
import CoreFoundation
import CryptoKit

struct SurTrust {
    let keyID: String
    let pin: String
    static let production = SurTrust(keyID: "metabolic-sur-2026-1",
        pin: "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==")
}

struct SurContentFile {
    let hash: String
    let size: Int
}
struct SurContentManifest {
    let build: Int
    let exercise: SurContentFile?
}
enum SurContentError: Error { case rejected, response, oversized, disk, cancelled }
enum SurUpdater {
    static let url = URL(string: "https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json")!
    static let blob = "https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/"
    static let contentOnly = true
    static let floor = 1000352 // already independently verified public v2 SHA / build
    static let manifestLimit = 256 * 1024
    static let objectLimit = 2 * 1024 * 1024
    static let slotLimit = 4 * 1024 * 1024
    static let throttle: TimeInterval = 6 * 3600
    static func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
    static func exact(_ m: [String: Any], _ keys: String) -> Bool {
        Set(m.keys) == Set(keys.split(separator: " ").map(String.init))
    }
    static func int(_ x: Any?) -> Int? {
        guard let n = x as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
              n.doubleValue.isFinite, n.doubleValue == n.doubleValue.rounded(),
              abs(n.doubleValue) < 9007199254740992 else { return nil }
        return Int(n.int64Value)
    }
    static func match(_ s: String, _ pattern: String) -> Bool {
        s.range(of: pattern, options: .regularExpression) != nil
    }
    static func version(_ s: Any?, atMost current: [Int]) -> Bool {
        guard let x = s as? String, match(x, "^[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}$") else { return false }
        let parts = x.split(separator: ".").compactMap { Int($0) }
        return parts.count == 3 && !current.lexicographicallyPrecedes(parts)
    }
    static func date(_ s: Any?) -> Date? {
        guard let x = s as? String, match(x, "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$") else { return nil }
        return ISO8601DateFormatter().date(from: x)
    }
    static func validPath(_ p: String) -> Bool {
        !p.isEmpty && p.utf8.count <= 512 && !p.hasPrefix("/") && !p.contains("\\") &&
        !p.contains("\0") && p.split(separator: "/", omittingEmptySubsequences: false).allSatisfy {
            !$0.isEmpty && $0 != "." && $0 != ".."
        }
    }
    static func verify(_ bytes: Data, trust: SurTrust = .production, now: Date = Date()) throws -> SurContentManifest {
        guard bytes.count <= manifestLimit, let m = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              exact(m, "schemaVersion appId channel releaseId version buildNumber createdAt expiresAt minNativeVersion minSurVersion bridge entrypoint blobBaseUrl files totalSizeBytes rollout health signature"),
              let canonical = SurCanonical.encode(m), bytes == canonical || bytes == canonical + Data([10]),
              int(m["schemaVersion"]) == 2, m["appId"] as? String == "metabolic",
              m["channel"] as? String == "stable", m["entrypoint"] as? String == "index.html",
              m["blobBaseUrl"] as? String == blob, let build = int(m["buildNumber"]), build >= floor,
              let release = m["releaseId"] as? String, match(release, "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$"), !release.contains(".."),
              let ver = m["version"] as? String, match(ver, "^[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}$"),
              version(m["minNativeVersion"], atMost: [1,0,0]), version(m["minSurVersion"], atMost: [0,1,0]),
              let created = date(m["createdAt"]), created <= now.addingTimeInterval(300),
              m["expiresAt"] is NSNull || (date(m["expiresAt"]).map { $0 > now } ?? false),
              let bridge = m["bridge"] as? [String: Any], exact(bridge,"min max"),
              let lo = int(bridge["min"]), let hi = int(bridge["max"]), lo <= 1, hi >= 1, lo >= 0,
              let rollout = m["rollout"] as? [String: Any], exact(rollout,"percent"), int(rollout["percent"]) == 100,
              let health = m["health"] as? [String: Any], exact(health,"requiredChecks timeoutMs"),
              let deadline = int(health["timeoutMs"]), deadline > 0,
              let checks = health["requiredChecks"] as? [String], !checks.isEmpty,
              Set(checks).isSubset(of: ["booted", "first-render"]),
              let sig = m["signature"] as? [String: Any], exact(sig,"algorithm keyId value"),
              sig["algorithm"] as? String == "ecdsa-p256-sha256", sig["keyId"] as? String == trust.keyID,
              let v = sig["value"] as? String, let der = Data(base64Encoded: v), der.base64EncodedString() == v,
              der.count >= 8, der.count <= 72, let spki = Data(base64Encoded: trust.pin),
              let key = try? P256.Signing.PublicKey(derRepresentation: spki),
              let signature = try? P256.Signing.ECDSASignature(derRepresentation: der),
              let files = m["files"] as? [[String: Any]], !files.isEmpty, files.count <= 4096,
              let declared = int(m["totalSizeBytes"]), declared >= 0, declared <= 128 * 1024 * 1024
        else { throw SurContentError.rejected }
        var copy = m; copy.removeValue(forKey: "signature")
        guard let payload = SurCanonical.encode(copy), key.isValidSignature(signature, for: payload) else { throw SurContentError.rejected }
        var seen = Set<String>(), total = 0, indexFound = false
        var exercise: SurContentFile?
        for f in files {
            guard exact(f, "kind path sha256 sizeBytes"),
                  let path = f["path"] as? String, validPath(path), seen.insert(path.lowercased()).inserted,
                  let kind = f["kind"] as? String, ["interface","logic","assets","content"].contains(kind),
                  let hash = f["sha256"] as? String, match(hash, "^[0-9a-f]{64}$"),
                  let size = int(f["sizeBytes"]), size >= 0, size <= 25 * 1024 * 1024
            else { throw SurContentError.rejected }
            total += size
            guard total <= declared else { throw SurContentError.rejected }
            if path == "index.html" { indexFound = kind == "interface" }
            // Deliberately NEVER fetch non-content files, even validly signed.
            // An authenticated manifest may enumerate interface files for Android.
            if kind == "content" {
                guard path == "exercises.json", size > 0, size <= objectLimit, exercise == nil else { throw SurContentError.rejected }
                exercise = SurContentFile(hash: hash, size: size)
            }
        }
        guard total == declared, indexFound else { throw SurContentError.rejected }
        return SurContentManifest(build: build, exercise: exercise)
    }
    static func cleanText(_ v: Any?, max: Int) -> Bool {
        guard let s = v as? String, !s.isEmpty, s.utf8.count <= max,
              !s.contains("<"),
              !s.unicodeScalars.contains(where: { $0.value < 32 && $0.value != 9 && $0.value != 10 && $0.value != 13 })
        else { return false }
        let low = s.lowercased()
        return !low.contains("javascript:") && !low.contains("data:") &&
            !low.contains("http://") && !low.contains("https://")
    }
    static func ids(_ data: Data, required: Set<String> = []) throws -> Set<String> {
        guard data.count <= objectLimit,
              let m = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              exact(m,"source license revision items"), m["source"] as? String == "Free Exercise DB",
              m["license"] as? String == "Unlicense / public domain",
              let revision = m["revision"] as? String, match(revision,"^[0-9a-f]{40}$"),
              let items = m["items"] as? [[String: Any]], !items.isEmpty, items.count <= 2000
        else { throw SurContentError.rejected }
        var ids = Set<String>()
        for e in items {
            guard exact(e,"id name force level mechanic equipment primaryMuscles secondaryMuscles instructions category images"),
                  let id = e["id"] as? String, cleanText(id,max: 200), !id.contains("/"), !id.contains("\\"), ids.insert(id).inserted,
                  cleanText(e["name"],max: 200), cleanText(e["level"],max: 80), cleanText(e["category"],max: 80)
            else { throw SurContentError.rejected }
            for k in ["force","mechanic","equipment"] {
                guard e[k] is NSNull || cleanText(e[k],max: 120) else { throw SurContentError.rejected }
            }
            for k in ["primaryMuscles","secondaryMuscles","instructions"] {
                guard let a = e[k] as? [String], a.count <= 32,
                      a.allSatisfy({ (k == "instructions" && $0.isEmpty) || cleanText($0,max: k == "instructions" ? 4096 : 120) })
                else { throw SurContentError.rejected }
            }
            guard let pictures = e["images"] as? [String], pictures.count <= 8,
                  pictures.allSatisfy({ $0.utf8.count <= 256 && match($0,"^[A-Za-z0-9_ .()'&+,-]+/[0-9]+\\.jpg$") && !$0.contains("..") })
            else { throw SurContentError.rejected }
        }
        guard required.isSubset(of: ids) else { throw SurContentError.rejected }
        return ids
    }
    static func verifyExercise(_ data: Data, file: SurContentFile, required: Set<String>) throws -> Set<String> {
        guard data.count == file.size, hash(data) == file.hash else { throw SurContentError.rejected }
        return try ids(data, required: required)
    }
}

struct SurContentSlot: Codable {
    let manifest: Data
    let object: Data
}
struct SurContentState: Codable {
    var lastCheck: Double = 0
    var floor: Int = SurUpdater.floor
    var etag: String?
}
struct SurContentStore {
    let root: URL
    let bundledIDs: Set<String>
    let trust: SurTrust
    init(root: URL, bundledIDs: Set<String>, trust: SurTrust = .production) {
        self.root = root; self.bundledIDs = bundledIDs; self.trust = trust
    }
    static func installed(bundle: Bundle = .main) -> SurContentStore? {
        guard let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first,
              let source = bundle.resourceURL?.appendingPathComponent("www/exercises.json"),
              let raw = try? Data(contentsOf: source),
              let ids = try? SurUpdater.ids(raw), !ids.isEmpty else { return nil }
        return SurContentStore(root: base.appendingPathComponent("MeTABolic-sur-v2-ios-data", isDirectory: true), bundledIDs: ids)
    }
    func file(_ name: String) -> URL { root.appendingPathComponent(name) }
    func read(_ name: String, max: Int) -> Data? {
        let url = file(name)
        guard let a = try? FileManager.default.attributesOfItem(atPath: url.path),
              a[.type] as? FileAttributeType == .typeRegular,
              let size = a[.size] as? NSNumber, size.intValue <= max else { return nil }
        guard let d = try? Data(contentsOf: url), d.count <= max else { return nil }
        return d
    }
    func valid(_ name: String) -> (SurContentSlot, SurContentManifest, Set<String>)? {
        guard let d = read(name,max: SurUpdater.slotLimit),
              let s = try? JSONDecoder().decode(SurContentSlot.self,from: d),
              let m = try? SurUpdater.verify(s.manifest,trust: trust), let f = m.exercise,
              let ids = try? SurUpdater.verifyExercise(s.object,file: f,required: bundledIDs) else { return nil }
        return (s,m,ids)
    }
    func selected() -> (SurContentSlot, SurContentManifest, Set<String>)? {
        valid("current.json") ?? valid("previous.json")
    }
    func state() throws -> SurContentState {
        if FileManager.default.fileExists(atPath: file("state.json").path) {
            guard let data = read("state.json",max: 8192) else { throw SurContentError.disk }
            return try JSONDecoder().decode(SurContentState.self,from: data)
        }
        return SurContentState()
    }
    func write<T: Encodable>(_ value: T, name: String) throws {
        try FileManager.default.createDirectory(at: root,withIntermediateDirectories: true)
        try JSONEncoder().encode(value).write(to: file(name),options: .atomic)
    }
    func activate(manifest: Data, object: Data, floor: Int) throws {
        let m = try SurUpdater.verify(manifest,trust: trust)
        let prior = selected()
        guard let f = m.exercise, m.build > max(floor,prior?.1.build ?? SurUpdater.floor) else { throw SurContentError.rejected }
        _ = try SurUpdater.verifyExercise(object,file: f,required: bundledIDs.union(prior?.2 ?? []))
        if let prior = prior { try write(prior.0,name: "previous.json") }
        try write(SurContentSlot(manifest: manifest,object: object),name: "current.json")
    }
}

final class SurNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
struct SurTransport {
    static func fetch(_ url: URL, limit: Int, etag: String? = nil) async throws -> (Int, Data, String?) {
        let config = URLSessionConfiguration.ephemeral
        config.allowsCellularAccess = false
        config.allowsExpensiveNetworkAccess = false
        config.allowsConstrainedNetworkAccess = false
        config.waitsForConnectivity = false
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 30
        var req = URLRequest(url: url,cachePolicy: .reloadIgnoringLocalCacheData,timeoutInterval: 15)
        req.setValue("identity",forHTTPHeaderField: "Accept-Encoding")
        if let etag = etag, etag.utf8.count <= 512, !etag.contains("\r"), !etag.contains("\n") {
            req.setValue(etag,forHTTPHeaderField: "If-None-Match")
        }
        let session = URLSession(configuration: config,delegate: SurNoRedirect(),delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (bytes,response) = try await session.bytes(for: req)
        guard let http = response as? HTTPURLResponse, http.url == url,
              http.statusCode == 200 || http.statusCode == 304 else { throw SurContentError.response }
        if http.statusCode == 304 { return (304,Data(),nil) }
        guard http.expectedContentLength < 0 || http.expectedContentLength <= Int64(limit) else { throw SurContentError.oversized }
        var data = Data()
        for try await b in bytes {
            try Task.checkCancellation()
            guard data.count < limit else { throw SurContentError.oversized }
            data.append(b)
        }
        return (200,data,http.value(forHTTPHeaderField: "ETag"))
    }
}
actor SurContentClient {
    let store: SurContentStore
    var checking = false
    init(store: SurContentStore) { self.store = store }
    func check() async {
        guard !checking, !Task.isCancelled, !ProcessInfo.processInfo.isLowPowerModeEnabled else { return }
        checking = true
        defer { checking = false }
        do {
            var state = try store.state()
            let now = Date().timeIntervalSince1970
            guard state.lastCheck <= now, now - state.lastCheck >= SurUpdater.throttle else { return }
            state.floor = max(state.floor,store.selected()?.1.build ?? SurUpdater.floor)
            state.lastCheck = now // durable before attempting network, including failures
            try store.write(state,name: "state.json")
            let (status,raw,etag) = try await SurTransport.fetch(SurUpdater.url,limit: SurUpdater.manifestLimit,etag: state.etag)
            try Task.checkCancellation()
            if status == 304 { return }
            let m = try SurUpdater.verify(raw)
            guard m.build >= state.floor else { return }
            if let f = m.exercise, m.build > state.floor {
                guard !ProcessInfo.processInfo.isLowPowerModeEnabled,
                      let objectURL = URL(string: SurUpdater.blob + f.hash) else { return }
                let (status,object,_) = try await SurTransport.fetch(objectURL,limit: f.size)
                try Task.checkCancellation()
                guard status == 200 else { return }
                try store.activate(manifest: raw,object: object,floor: state.floor)
            }
            state.floor = max(state.floor,m.build)
            state.etag = etag.flatMap { $0.utf8.count <= 512 && !$0.contains("\r") && !$0.contains("\n") ? $0 : nil }
            try store.write(state,name: "state.json")
        } catch { /* No remote errors may interfere with bundled/offline app. */ }
    }
}

enum SurCanonical {
 static func encode(_ v:Any)->Data? { str(v)?.data(using:.utf8) }
 static func str(_ v:Any)->String? {
  if v is NSNull { return "null" }
  if let n=v as? NSNumber {
    if CFGetTypeID(n)==CFBooleanGetTypeID() { return n.boolValue ? "true" : "false" }
    let d=n.doubleValue; guard d==d.rounded(), abs(d)<9007199254740992 else { return nil }
    return String(n.int64Value) }
  if let s=v as? String {
    var o="\""
    for c in s.unicodeScalars { switch c {
      case "\"": o+="\\\""
      case "\\": o+="\\\\"
      case "\u{8}": o+="\\b"
      case "\u{c}": o+="\\f"
      case "\n": o+="\\n"
      case "\r": o+="\\r"
      case "\t": o+="\\t"
      default: o += c.value<0x20 ? String(format:"\\u%04x",c.value) : String(c) } }
    return o+"\"" }
  if let a=v as? [Any] { let x=a.compactMap(str); return x.count==a.count ? "["+x.joined(separator:",")+"]" : nil }
  if let m=v as? [String:Any] {
    var x:[String]=[]
    for k in m.keys.sorted(by: { $0.utf16.lexicographicallyPrecedes($1.utf16) }) {
      guard let a=str(k), let b=str(m[k]!) else { return nil }; x.append(a+":"+b) }
    return "{"+x.joined(separator:",")+"}" }
  return nil } }

import Foundation
import CryptoKit

@main struct Qualification {
    static func require(_ condition: @autoclosure () -> Bool, _ name: String) {
        guard condition() else { fatalError(name) }
        print("PASS \(name)")
    }
    static func rejected(_ name: String, _ f: () throws -> Void) {
        do { try f(); fatalError("Unexpected acceptance: \(name)") } catch { print("PASS rejects \(name)") }
    }
    static func makeExercise(_ ids: [String]) throws -> Data {
        let items = ids.map { id -> [String: Any] in [
            "id":id,"name":id,"force":"push","level":"beginner","mechanic":"compound",
            "equipment":"body only","primaryMuscles":["chest"],"secondaryMuscles":[],
            "instructions":["Move slowly."],"category":"strength","images":["Fixture/0.jpg"]
        ]}
        return try JSONSerialization.data(withJSONObject:[
            "source":"Free Exercise DB","license":"Unlicense / public domain","revision":String(repeating:"f",count:40),"items":items
        ],options:[.sortedKeys])
    }
    static func main() throws {
        let args = CommandLine.arguments
        let production = try Data(contentsOf: URL(fileURLWithPath: args[1]))
        let prod = try SurUpdater.verify(production)
        require(prod.build == 1000352 && prod.exercise == nil,"real current manifest authenticates but does not authorize executable or data download")
        let baseline = try Data(contentsOf: URL(fileURLWithPath: args[2]))
        let ids = try SurUpdater.ids(baseline)
        require(ids.count == 880,"exact existing exercise catalog accepted")
        let k = P256.Signing.PrivateKey()
        let trust = SurTrust(keyID:"fixture-ios",pin:k.publicKey.derRepresentation.base64EncodedString())
        let date = ISO8601DateFormatter().string(from: Date())
        func manifest(_ build: Int, _ object: Data, mutate: (inout [String:Any])->Void = {_ in}) throws -> Data {
            let entry: [String:Any] = ["kind":"interface","path":"index.html","sha256":String(repeating:"a",count:64),"sizeBytes":1]
            let exercise: [String:Any] = ["kind":"content","path":"exercises.json","sha256":SurUpdater.hash(object),"sizeBytes":object.count]
            var m: [String:Any] = ["schemaVersion":2,"appId":"metabolic","channel":"stable","releaseId":"fixture-\(build)",
                "version":"1.0.0","buildNumber":build,"createdAt":date,"expiresAt":NSNull(),"minNativeVersion":"1.0.0",
                "minSurVersion":"0.1.0","bridge":["min":1,"max":1],"entrypoint":"index.html","blobBaseUrl":SurUpdater.blob,
                "files":[entry,exercise],"totalSizeBytes":1+object.count,"rollout":["percent":100],
                "health":["requiredChecks":["booted","first-render"],"timeoutMs":8000]]
            mutate(&m)
            let signed = try k.signature(for: SurCanonical.encode(m)!)
            m["signature"] = ["algorithm":"ecdsa-p256-sha256","keyId":trust.keyID,"value":signed.derRepresentation.base64EncodedString()]
            return SurCanonical.encode(m)!
        }
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at:root) }
        let store = SurContentStore(root:root,bundledIDs:["baseline"],trust:trust)
        let a = try makeExercise(["baseline","added"]), b = try makeExercise(["baseline","added","third"])
        let m1 = try manifest(1000353,a), m2 = try manifest(1000354,b)
        let v1 = try SurUpdater.verify(m1,trust:trust)
        require(v1.exercise?.hash == SurUpdater.hash(a),"fixture authenticated content projection")
        rejected("fixture key against production trust") { _ = try SurUpdater.verify(m1) }
        rejected("tampered signed manifest") {
            var m = try JSONSerialization.jsonObject(with:m1) as! [String:Any]
            m["buildNumber"]=1000370
            _ = try SurUpdater.verify(SurCanonical.encode(m)!,trust:trust)
        }
        rejected("noncanonical whitespace") { _ = try SurUpdater.verify(Data([32])+m1,trust:trust) }
        rejected("wrong app") { _ = try SurUpdater.verify(manifest(1000355,b){$0["appId"]="other"},trust:trust) }
        rejected("partial rollout") { _ = try SurUpdater.verify(manifest(1000355,b){$0["rollout"]=["percent":20]},trust:trust) }
        rejected("expired") { _ = try SurUpdater.verify(manifest(1000355,b){$0["expiresAt"]="2020-01-01T00:00:00Z"},trust:trust) }
        rejected("misclassified executable") { _ = try SurUpdater.verify(manifest(1000355,b) {
            var f = $0["files"] as! [[String:Any]]; f[1]["path"]="app.js"; $0["files"]=f
        },trust:trust) }
        try store.activate(manifest:m1,object:a,floor:SurUpdater.floor)
        require(store.selected()?.0.object == a,"first signed data installed")
        try store.activate(manifest:m2,object:b,floor:1000353)
        require(store.selected()?.0.object == b,"successor signed data installed")
        rejected("rollback") { try store.activate(manifest:m1,object:a,floor:1000354) }
        rejected("content tamper") { try store.activate(manifest:manifest(1000355,b),object:a,floor:1000354) }
        let lost = try makeExercise(["baseline","third"])
        rejected("prior ID removed") { try store.activate(manifest:manifest(1000355,lost),object:lost,floor:1000354) }
        let invalid = try makeExercise(["<script>"])
        rejected("injectable data") { _ = try SurUpdater.ids(invalid) }
        try Data("corrupt".utf8).write(to:store.file("current.json"),options:.atomic)
        require(store.selected()?.0.object == a,"corrupt current offline fallback")
        try Data("corrupt".utf8).write(to:store.file("previous.json"),options:.atomic)
        require(store.selected() == nil,"both corrupt slots fall back to bundled")
    }
}

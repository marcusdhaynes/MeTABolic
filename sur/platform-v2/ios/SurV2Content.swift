// Held iOS policy: only inert server data/config, never remote app code.
// This is not connected to WKWebView or HealthKit. The existing factory
// application stays unchanged until a reviewed content consumer is qualified.
import Foundation
import CoreFoundation
import CryptoKit

enum IOSV2Content {
 static let feed=URL(string:"https://marcusdhaynes.github.io/MeTABolic/sur-v2/ios-content/stable.json")!
 static let blob="https://marcusdhaynes.github.io/MeTABolic/sur-v2/ios-content/objects/"
 static let keyId="metabolic-sur-2026-1"
 static let legacy="MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEA0fCB3qZud+CflzAu+VH17+TOp1UrrFOyNGmkoZ/ItM9VtG+VlQ0r2mcIgtsjUJslwfSAM+UXjkCVZmDCjR/wA=="
 static let maxManifest=256*1024,maxObject=25*1024*1024,maxTotal=128*1024*1024
 static func canonical(_ value:Any)->String?{
  if value is NSNull{return "null"}
  if let n=value as? NSNumber{
   if CFGetTypeID(n)==CFBooleanGetTypeID(){return n.boolValue ? "true":"false"}
   let d=n.doubleValue;guard d==d.rounded(),abs(d)<=9007199254740991 else{return nil};return String(n.int64Value)
  }
  if let s=value as? String{
   var out="\""
   for c in s.unicodeScalars{switch c{
    case "\"":out+="\\\""
    case "\\":out+="\\\\"
    case "\u{8}":out+="\\b"
    case "\u{c}":out+="\\f"
    case "\n":out+="\\n"
    case "\r":out+="\\r"
    case "\t":out+="\\t"
    default:out += c.value<0x20 ? String(format:"\\u%04x",c.value):String(c)
   }}
   return out+"\""
  }
  if let a=value as? [Any]{let x=a.compactMap(canonical);return x.count==a.count ? "["+x.joined(separator:",")+"]":nil}
  if let m=value as? [String:Any]{var x:[String]=[]
   for k in m.keys.sorted(by:{$0.utf16.lexicographicallyPrecedes($1.utf16)}){guard let a=canonical(k),let v=m[k],let b=canonical(v) else{return nil};x.append(a+":"+b)}
   return "{"+x.joined(separator:",")+"}"
  }
  return nil
 }
 static func integer(_ v:Any?)->Int?{guard let n=v as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID(),n.doubleValue==n.doubleValue.rounded(),abs(n.doubleValue)<=9007199254740991 else{return nil};return n.intValue}
 static func hex(_ s:String,_ length:Int)->Bool{s.utf8.count==length&&s.utf8.allSatisfy{(48...57).contains($0)||(97...102).contains($0)}}
 static func allowedPath(_ s:String)->Bool{
  guard s.utf8.count<=512,s.hasPrefix("content/"),!s.contains("\\"),!s.contains(":") else{return false}
  let parts=s.split(separator:"/",omittingEmptySubsequences:false)
  guard parts.allSatisfy({ p in !p.isEmpty && p != "." && p != ".." && !p.hasPrefix(".") && !p.hasSuffix(".") && p.utf8.count<=255 && p.utf8.allSatisfy{(48...57).contains($0)||(65...90).contains($0)||(97...122).contains($0)||[45,46,95].contains($0)} }) else{return false}
  guard let last=parts.last?.split(separator:".").last else{return false}
  // No HTML/CSS/JS/WASM, fonts, packages, scripts, binaries or executable config.
  return ["json","txt","png","jpg","jpeg","webp"].contains(last.lowercased())
 }
 static func verify(_ raw:Data,pin:String,floor:Int)->Bool{
  guard raw.count<=maxManifest,pin != legacy,let spki=Data(base64Encoded:pin),spki.count==91,
   let key=try? P256.Signing.PublicKey(derRepresentation:spki),
   let m=try? JSONSerialization.jsonObject(with:raw) as? [String:Any],
   let sig=m["signature"] as? [String:Any],Set(sig.keys)==Set(["algorithm","keyId","value"]),
   sig["algorithm"] as? String=="ecdsa-p256-sha256",sig["keyId"] as? String==keyId,
   let value=sig["value"] as? String,let der=Data(base64Encoded:value),
   let signature=try? P256.Signing.ECDSASignature(derRepresentation:der) else{return false}
  var unsigned=m;unsigned.removeValue(forKey:"signature")
  guard let canonical=canonical(unsigned)?.data(using:.utf8),key.isValidSignature(signature,for:canonical) else{return false}
  let top=Set(["schemaVersion","appId","channel","releaseId","version","buildNumber","createdAt","expiresAt","minNativeVersion","minSurVersion","bridge","entrypoint","blobBaseUrl","files","totalSizeBytes","rollout","health","signature"])
  guard Set(m.keys)==top,integer(m["schemaVersion"])==2,m["appId"] as? String=="metabolic",m["channel"] as? String=="stable",m["blobBaseUrl"] as? String==blob,
   m["entrypoint"] as? String=="content/catalog.json",m["version"] as? String=="1.0.0",m["expiresAt"] is NSNull,
   m["minNativeVersion"] as? String=="1.0.0",m["minSurVersion"] as? String=="0.1.0",
   let bridge=m["bridge"] as? [String:Any],Set(bridge.keys)==Set(["min","max"]),integer(bridge["min"])==1,integer(bridge["max"])==1,
   let rollout=m["rollout"] as? [String:Any],Set(rollout.keys)==Set(["percent"]),integer(rollout["percent"])==100,
   let health=m["health"] as? [String:Any],Set(health.keys)==Set(["timeoutMs","requiredChecks"]),integer(health["timeoutMs"])==8000,health["requiredChecks"] as? [String]==["booted","first-render"],
   let created=m["createdAt"] as? String,created.utf8.count==20,created.hasSuffix("Z"),
   let build=integer(m["buildNumber"]),build>=floor,build>=1_000_000,
   let id=m["releaseId"] as? String,!id.isEmpty,id.utf8.count<=128,!id.contains(".."),id.utf8.allSatisfy({(48...57).contains($0)||(65...90).contains($0)||(97...122).contains($0)||[45,46,95].contains($0)}),
   let files=m["files"] as? [[String:Any]],!files.isEmpty,files.count<=4096 else{return false}
  var seen=Set<String>(),total=0,entry=false
  for f in files{
   guard Set(f.keys)==Set(["path","kind","sha256","sizeBytes"]),f["kind"] as? String=="content",
    let p=f["path"] as? String,allowedPath(p),seen.insert(p.lowercased()).inserted,
    let h=f["sha256"] as? String,hex(h,64),let size=integer(f["sizeBytes"]),size>=0,size<=maxObject,total<=maxTotal-size else{return false}
   total+=size;if p=="content/catalog.json"{entry=true}
  }
  return entry&&integer(m["totalSizeBytes"])==total
 }
}
enum V2Network:Equatable {case offline,unknown,metered,unmetered}
enum V2Power:Equatable {case unknown,discharging,charging}
struct V2AttemptJournal:Codable {var lastAttempt:UInt64?}
struct V2Ticket:Equatable {let epoch:UInt64}
struct V2LaunchPolicy {
 static let throttle:UInt64=6*60*60*1000
 var journal:V2AttemptJournal
 private var foreground=false
 private var epoch:UInt64=0
 private var inFlight:V2Ticket?
 init(journal:V2AttemptJournal){self.journal=journal}
 mutating func setForeground(_ on:Bool){if foreground==on{return};foreground=on;epoch &+= 1;if !on{inFlight=nil}}
 mutating func begin(now:UInt64,network:V2Network,pending:Bool,persist:(V2AttemptJournal)->Bool)->V2Ticket?{
  guard foreground,!pending,inFlight==nil else{return nil}
  if let prev=journal.lastAttempt,now<prev || now-prev<Self.throttle{return nil}
  let next=V2AttemptJournal(lastAttempt:now);guard persist(next) else{return nil};journal=next
  guard network != .offline,network != .unknown else{return nil}
  epoch &+= 1;let t=V2Ticket(epoch:epoch);inFlight=t;return t
 }
 func transfer(_ t:V2Ticket,delta:UInt64,network:V2Network,power:V2Power)->Bool{
  guard foreground,t==inFlight,t.epoch==epoch,delta<=128*1024*1024,network != .offline,network != .unknown else{return false}
  if network == .metered&&delta>2*1024*1024{return false}
  if delta>25*1024*1024&&(network != .unmetered||power != .charging){return false}
  return true
 }
 mutating func finish(_ t:V2Ticket){if inFlight==t{inFlight=nil}}
}

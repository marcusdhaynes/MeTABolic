import Foundation
func require(_ b:@autoclosure()->Bool,_ msg:String){if !b(){fatalError(msg)}}
let arg=CommandLine.arguments[1],bytes=try Data(contentsOf:URL(fileURLWithPath:arg))
let v=try JSONSerialization.jsonObject(with:bytes) as! [String:Any],pin=v["publicKey"] as! String
func raw(_ k:String)->Data{try! JSONSerialization.data(withJSONObject:v[k]!)}
require(IOSV2Content.verify(raw("iosGood"),pin:pin,floor:1_000_000),"content-only signed data rejected")
for k in ["good","iosCodeKind","iosJS","iosWrongPath","iosWrongKey","iosTamper","legacyKeyId"]{require(!IOSV2Content.verify(raw(k),pin:pin,floor:1_000_000),"accepted unsafe "+k)}
require(!IOSV2Content.verify(raw("iosGood"),pin:IOSV2Content.legacy,floor:0),"accepted legacy root")
require(!IOSV2Content.verify(raw("iosGood"),pin:pin,floor:1_000_002),"accepted downgrade")
var p=V2LaunchPolicy(journal:V2AttemptJournal(lastAttempt:nil))
require(p.begin(now:1,network:.unmetered,pending:false,persist:{_ in true})==nil,"background attempt")
p.setForeground(true);require(p.begin(now:1,network:.offline,pending:false,persist:{$0.lastAttempt==1})==nil,"offline attempt")
p=V2LaunchPolicy(journal:try JSONDecoder().decode(V2AttemptJournal.self,from:JSONEncoder().encode(p.journal)));p.setForeground(true)
require(p.begin(now:2,network:.unmetered,pending:false,persist:{_ in true})==nil,"persisted throttle")
require(p.begin(now:V2LaunchPolicy.throttle+1,network:.unmetered,pending:false,persist:{_ in false})==nil,"failed write")
let t=p.begin(now:V2LaunchPolicy.throttle+1,network:.unmetered,pending:false,persist:{_ in true})!
require(!p.transfer(t,delta:2*1024*1024+1,network:.metered,power:.charging),"metered large")
require(!p.transfer(t,delta:25*1024*1024+1,network:.unmetered,power:.unknown),"unknown power")
require(p.transfer(t,delta:25*1024*1024+1,network:.unmetered,power:.charging),"charging unmetered")
p.finish(t);let next=p.begin(now:V2LaunchPolicy.throttle*2+1,network:.unmetered,pending:false,persist:{_ in true})!;require(next != t,"attempt ticket reused");require(!p.transfer(t,delta:1,network:.unmetered,power:.charging),"stale attempt ticket survived")
p.setForeground(false);p.setForeground(true);require(!p.transfer(next,delta:1,network:.unmetered,power:.charging),"background ticket survived")
print("PASS iOS inert content-only signature/path/key rejection, persisted throttle, metered/charging and foreground cancellation; no downloaded code or actual activation")

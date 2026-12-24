import AppKit
import ApplicationServices
import Foundation
let mode=CommandLine.arguments[1]
let pid=pid_t(CommandLine.arguments[2])!
func attr(_ el:AXUIElement,_ name:String)->CFTypeRef? {
 var v:CFTypeRef?
 return AXUIElementCopyAttributeValue(el,name as CFString,&v) == .success ? v:nil
}
func text(_ el:AXUIElement,_ name:String)->String { (attr(el,name) as? String) ?? "" }
func collect(_ el:AXUIElement,_ depth:Int,_ out:inout [AXUIElement]) {
 if depth>28 || out.count>5000 {return}
 out.append(el)
 for c in (attr(el,kAXChildrenAttribute as String) as? [AXUIElement]) ?? [] {collect(c,depth+1,&out)}
}
func selected(_ el:AXUIElement)->Bool? {
 if let v=attr(el,kAXValueAttribute as String) as? NSNumber {return v.intValue != 0}
 if let v=attr(el,kAXSelectedAttribute as String) as? NSNumber{return v.boolValue}
 return nil
}
func window()->Bool {
 let list=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] ?? []
 for w in list where (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value==pid {
  let layer=(w[kCGWindowLayer as String] as? NSNumber)?.intValue ?? -1
  let bounds=w[kCGWindowBounds as String] as? [String:Any] ?? [:]
  let width=(bounds["Width"] as? NSNumber)?.doubleValue ?? 0
  let height=(bounds["Height"] as? NSNumber)?.doubleValue ?? 0
  if layer==0 && width>20 && height>20{
    print("actual onscreen native window id=\((w[kCGWindowNumber as String] as? NSNumber)?.intValue ?? 0) width=\(width) height=\(height)")
    return true
  }
 }
 return false
}
if mode=="activate"{
 guard let app=NSRunningApplication(processIdentifier:pid) else{exit(1)}
 _=app.activate(options:[.activateAllWindows,.activateIgnoringOtherApps]); exit(0)
}
if mode=="terminate"{
 guard let app=NSRunningApplication(processIdentifier:pid) else{exit(1)}
 exit(app.terminate() ? 0:1)
}
if mode=="window"{exit(window() ? 0:1)}
if !AXIsProcessTrusted(){print("No macOS accessibility trust on hosted runner; no prompt or settings change");exit(3)}
let root=AXUIElementCreateApplication(pid)
func elements()->[AXUIElement]{var els:[AXUIElement]=[];collect(root,0,&els);return els}
func matches(_ e:AXUIElement,_ name:String)->Bool {
 return [text(e,kAXTitleAttribute as String),text(e,kAXDescriptionAttribute as String),text(e,kAXValueAttribute as String)].contains(name)
}
func press(_ name:String)->Bool{
 for e in elements() where matches(e,name){
  if AXUIElementPerformAction(e,kAXPressAction as CFString) == .success {fputs("Actual AX navigation: "+name+"\n",stderr);return true}
 }
 return false
}
func units()->(AXUIElement,AXUIElement,Bool,Bool)?{
 let els=elements()
 let m=els.first{matches($0,"Metric") && selected($0) != nil}
 let i=els.first{matches($0,"Imperial") && selected($0) != nil}
 if let m=m,let i=i,let a=selected(m),let b=selected(i),a != b{return (m,i,a,b)}
 return nil
}
func waitUnits(_ seconds:Int)->(AXUIElement,AXUIElement,Bool,Bool)?{
 for _ in 0..<seconds{if let u=units(){return u};Thread.sleep(forTimeInterval:1)}
 return nil
}
if mode=="factory"{
 for _ in 0..<30{
  let names=elements().flatMap{[text($0,kAXTitleAttribute as String),text($0,kAXDescriptionAttribute as String),text($0,kAXValueAttribute as String)]}
  if names.contains("Home") && names.contains("Meals") && names.contains("Workouts") && names.contains(where:{$0.contains("WATER")}){print("PASS actual accessible bundled macOS dashboard controls");exit(0)}
  Thread.sleep(forTimeInterval:1)
 }
 exit(1)
}
var u=waitUnits(10)
if u==nil && press("Meals"){u=waitUnits(12)}
if u==nil && press("Open profile and preferences"){
 for _ in 0..<12{if press("Settings"){break};Thread.sleep(forTimeInterval:1)}
 u=waitUnits(20)
}
guard let first=u else{
 fputs("Actual accessibility proof did not reach expected controls\n",stderr)
 for e in elements().prefix(100){let role=text(e,kAXRoleAttribute as String),title=text(e,kAXTitleAttribute as String);if !title.isEmpty{fputs(role+" "+title+"\n",stderr)}}
 exit(1)
}
if mode=="seed"{
 let want=first.2 ? "Imperial":"Metric",target=first.2 ? first.1:first.0
 guard AXUIElementPerformAction(target,kAXPressAction as CFString) == .success else{exit(1)}
 for _ in 0..<15{
  if let next=units(),(want=="Imperial" && next.3)||(want=="Metric" && next.2){print(want);exit(0)}
  Thread.sleep(forTimeInterval:1)
 }
 exit(1)
}else if mode=="retain"{
 let want=CommandLine.arguments[3]
 if (want=="Imperial" && first.3)||(want=="Metric" && first.2){print("PASS actual macOS saved measurement preference restored: "+want);exit(0)}
 exit(1)
}
exit(1)

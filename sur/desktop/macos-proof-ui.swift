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
for _ in 0..<30{
 var els:[AXUIElement]=[];collect(root,0,&els)
 let names=els.flatMap{[text($0,kAXTitleAttribute as String),text($0,kAXDescriptionAttribute as String),text($0,kAXValueAttribute as String)]}.filter{!$0.isEmpty}
 if mode=="factory"{
   if names.contains("Home") && names.contains("Meals") && names.contains("Workouts") && names.contains(where:{$0.contains("WATER")}) {print("PASS actual accessible offline bundled macOS dashboard controls");exit(0)}
 }else{
   let metric=els.first{[text($0,kAXTitleAttribute as String),text($0,kAXDescriptionAttribute as String)].contains("Metric") && selected($0) != nil}
   let imperial=els.first{[text($0,kAXTitleAttribute as String),text($0,kAXDescriptionAttribute as String)].contains("Imperial") && selected($0) != nil}
   if let m=metric,let i=imperial,let a=selected(m),let b=selected(i),a != b{
     if mode=="seed"{
        let target=a ? i:m
        let want=a ? "Imperial":"Metric"
        if AXUIElementPerformAction(target,kAXPressAction as CFString) == .success {
          Thread.sleep(forTimeInterval:1)
          if selected(target)==true {print(want);exit(0)}
        }
     }else if mode=="retain"{
        let want=CommandLine.arguments[3]
        if (want=="Imperial" && b) || (want=="Metric" && a){print("PASS actual macOS saved measurement preference restored: \(want)");exit(0)}
     }
   }
 }
 Thread.sleep(forTimeInterval:1)
}
print("Actual accessibility proof did not reach expected controls")
exit(1)

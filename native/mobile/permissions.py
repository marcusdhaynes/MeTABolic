import pathlib,sys,xml.etree.ElementTree as ET,plistlib
if sys.argv[1]=='android':
 p=pathlib.Path('android/app/src/main/AndroidManifest.xml');ET.register_namespace('android','http://schemas.android.com/apk/res/android');tree=ET.parse(p);root=tree.getroot();key='{http://schemas.android.com/apk/res/android}name'
 if not any(x.get(key)=='android.permission.CAMERA' for x in root.findall('uses-permission')):ET.SubElement(root,'uses-permission',{key:'android.permission.CAMERA'})
 tree.write(p,encoding='utf-8',xml_declaration=True)
 # Native WebView scroll indicators are independent of CSS scrollbars.
 activity=next(pathlib.Path('android/app/src/main/java').rglob('MainActivity.java'))
 source=activity.read_text()
 if 'setVerticalScrollBarEnabled(false)' not in source:
  old='public class MainActivity extends BridgeActivity {}'
  assert old in source, 'Unexpected Android activity template'
  source=source.replace(old,'''public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle state) {
        super.onCreate(state);
        android.webkit.WebView webView = getBridge().getWebView();
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setScrollBarStyle(android.view.View.SCROLLBARS_INSIDE_OVERLAY);
    }
}''')
  activity.write_text(source)

else:
 p=pathlib.Path('ios/App/App/Info.plist');d=plistlib.loads(p.read_bytes());d['NSCameraUsageDescription']='Scan food barcodes when you choose to use the camera.';p.write_bytes(plistlib.dumps(d))
 # The storyboard's view controller is compiled in AppDelegate.swift, already in the target.
 root=pathlib.Path('ios/App/App')
 storyboard=root/'Base.lproj/Main.storyboard'
 source=storyboard.read_text()
 old='customClass="CAPBridgeViewController" customModule="Capacitor"'
 new='customClass="MetabolicBridgeViewController" customModule="App" customModuleProvider="target"'
 if new not in source:
  assert old in source, 'Unexpected iOS bridge storyboard'
  storyboard.write_text(source.replace(old,new))
 delegate=root/'AppDelegate.swift'
 source=delegate.read_text()
 if 'class MetabolicBridgeViewController' not in source:
  delegate.write_text(source+'''
import Capacitor
import WebKit

@objc(MetabolicBridgeViewController)
class MetabolicBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
}
''')

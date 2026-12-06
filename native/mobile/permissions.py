import pathlib,sys,xml.etree.ElementTree as ET,plistlib
if sys.argv[1]=='android':
 p=pathlib.Path('android/app/src/main/AndroidManifest.xml');ET.register_namespace('android','http://schemas.android.com/apk/res/android');tree=ET.parse(p);root=tree.getroot();key='{http://schemas.android.com/apk/res/android}name'
 if not any(x.get(key)=='android.permission.CAMERA' for x in root.findall('uses-permission')):ET.SubElement(root,'uses-permission',{key:'android.permission.CAMERA'})
 tree.write(p,encoding='utf-8',xml_declaration=True)
else:
 p=pathlib.Path('ios/App/App/Info.plist');d=plistlib.loads(p.read_bytes());d['NSCameraUsageDescription']='Scan food barcodes when you choose to use the camera.';p.write_bytes(plistlib.dumps(d))

#!/usr/bin/env python3
"""Copy checked-in native overlay into Capacitor's generated project."""
import argparse
import pathlib
import re
import shutil
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser()
parser.add_argument('--fixture-cert', default='')
parser.add_argument('--fixture-version', type=int)
parser.add_argument('--production-cert', default='')
parser.add_argument('--production-version', type=int)
args = parser.parse_args()
fixture = bool(args.fixture_cert)
if fixture and (args.production_cert or args.production_version is not None):
    parser.error('fixture and production options cannot be combined')
cert = args.fixture_cert if fixture else args.production_cert
version = args.fixture_version if fixture else args.production_version
if cert and (not re.fullmatch(r'[a-f0-9]{64}', cert) or not version or not 0 < version <= 2100000000):
    parser.error('a qualified channel needs a known SHA-256 certificate and positive versionCode')
if not cert and version is not None:
    parser.error('no version override without a signer')
if fixture and version not in (100001, 100002, 100003):
    parser.error('fixture codes must not collide with a distribution release')

root = pathlib.Path(__file__).resolve().parent
java = root / 'android/app/src/main/java/com/somniel/metabolic/android'
if not (java / 'MainActivity.java').is_file():
    parser.error('Generate the Android project with npx cap add android first')
for path in (root / 'android-updates').glob('*.java'):
    shutil.copyfile(path, java / path.name)
package = 'com.somniel.metabolic.android.updaterfixture' if fixture else 'com.somniel.metabolic.android'
(java / 'UpdateDistribution.java').write_text(f'''package com.somniel.metabolic.android;
// Generated build configuration; never load updater security settings remotely.
final class UpdateDistribution {{
    static final String PACKAGE = "{package}";
    static final String CERT = "{cert}";
    static final boolean FIXTURE = {str(fixture).lower()};
}}
''')
if cert:
    web = root / 'public'
    index = web / 'index.html'
    html = index.read_text()
    anchor = '<script type="module" src="android-updates.mjs"></script>'
    if anchor not in html:
        if '</body>' not in html:
            raise SystemExit('Cannot locate the bundled app body')
        index.write_text(html.replace('</body>', anchor + '</body>', 1))
    shutil.copyfile(root / 'android-updates/updates.mjs', web / 'android-updates.mjs')
if not cert:
    # The generated default app remains unable to request or perform APK installs.
    raise SystemExit(0)
manifest = root / 'android/app/src/main/AndroidManifest.xml'
ET.register_namespace('android', 'http://schemas.android.com/apk/res/android')
key = '{http://schemas.android.com/apk/res/android}'
tree = ET.parse(manifest)
app = tree.getroot().find('application')
if app is None:
    raise SystemExit('application missing from generated manifest')
for name in ('CAMERA', 'REQUEST_INSTALL_PACKAGES', 'UPDATE_PACKAGES_WITHOUT_USER_ACTION',
             'ACCESS_NETWORK_STATE', 'RECEIVE_BOOT_COMPLETED'):
    name = 'android.permission.' + name
    if not any(e.attrib.get(key + 'name') == name for e in tree.getroot().findall('uses-permission')):
        ET.SubElement(tree.getroot(), 'uses-permission', {key + 'name': name})
for element, clazz, other in (
    ('service', 'AndroidUpdateJob', {key + 'permission': 'android.permission.BIND_JOB_SERVICE'}),
    ('receiver', 'AndroidUpdateResult', {}),
):
    name = 'com.somniel.metabolic.android.' + clazz
    if not any(e.attrib.get(key + 'name') == name for e in app.findall(element)):
        ET.SubElement(app, element, {key + 'name': name, key + 'exported': 'false', **other})
if fixture:
    app.set(key + 'networkSecurityConfig', '@xml/update_fixture_network')
    net = manifest.parent / 'res/xml/update_fixture_network.xml'
    net.parent.mkdir(parents=True, exist_ok=True)
    net.write_text('''<network-security-config>
  <base-config cleartextTrafficPermitted="false"/>
  <domain-config cleartextTrafficPermitted="true"><domain>10.0.2.2</domain></domain-config>
</network-security-config>
''')
tree.write(manifest, encoding='utf-8', xml_declaration=True)
gradle = root / 'android/app/build.gradle'
content = gradle.read_text()
content, changes = re.subn(r'(?m)^([ \t]*versionCode) +\d+ *$', rf'\g<1> {version}', content)
if not changes:
    raise SystemExit('Cannot locate the generated versionCode')
if fixture:
    content = re.sub(r'(?m)^([ \t]*applicationId) +[\x22\x27][^\x22\x27]+[\x22\x27] *$', rf'\g<1> "{package}"', content)
gradle.write_text(content)

import pathlib
import tempfile
import unittest

import production_android as release


class ProductionGate(unittest.TestCase):
    def setUp(self):
        self.cert = 'a' * 64
        self.badging = "package: name='com.somniel.metabolic.android' versionCode='11'\ntargetSdkVersion:'35'\n"
        self.signature = f'Verified using v2 scheme (APK Signature Scheme v2): true\nSigner #1 certificate SHA-256 digest: {self.cert}\n'

    def test_happy_path(self):
        release.verify_apk(self.badging, self.signature, self.cert, 11)
        active = release.manifest(10, '1' * 64, 1024)
        release.newer(11, active, ['android-10', 'android-latest'])
        self.assertEqual(release.manifest(11, '2' * 64, 2048)['apkUrl'],
                         release.BASE + 'android-11/MeTABolic-Android.apk')

    def test_downgrade_or_collision(self):
        active = release.manifest(10, '1' * 64, 1024)
        for candidate, tags in [(10, []), (9, []), (11, ['android-11']), (11, ['android-12'])]:
            with self.subTest(candidate=candidate, tags=tags), self.assertRaises(ValueError):
                release.newer(candidate, active, tags)

    def test_wrong_signer_or_bad_metadata(self):
        for badging, signatures, cert in [
            (self.badging, self.signature, ''),
            (self.badging, self.signature, 'b' * 64),
            (self.badging, self.signature + 'V2 Signer: certificate SHA-256 digest: ' + 'b' * 64 + '\n', self.cert),
            (self.badging.replace("'35'", "'34'"), self.signature, self.cert),
            (self.badging.replace("'11'", "'12'"), self.signature, self.cert),
            (self.badging.replace('metabolic', 'fake'), self.signature, self.cert),
            (self.badging + 'application-debuggable\n', self.signature, self.cert),
        ]:
            with self.subTest(badging=badging, cert=cert), self.assertRaises(ValueError):
                release.verify_apk(badging, signatures, cert, 11)

    def test_broken_asset_or_channel_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / release.APK
            with self.assertRaisesRegex(ValueError, 'Missing'):
                release.verified_asset(path, 11, self.cert, path.parent)
            path.touch()
            with self.assertRaisesRegex(ValueError, 'empty'):
                release.verified_asset(path, 11, self.cert, path.parent)
        active = release.manifest(10, '1' * 64, 1024)
        active['apkUrl'] = 'https://invalid.example/not-the-apk'
        with self.assertRaisesRegex(ValueError, 'Invalid active channel'):
            release.newer(11, active, [])
        with self.assertRaisesRegex(ValueError, 'Invalid version'):
            release.manifest(11, '2' * 64, release.MAX_SIZE)

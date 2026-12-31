import hashlib, importlib.util, tempfile, unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("snapshot", Path(__file__).parents[1] / "scripts/catalog_snapshot.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.items = {"catalog.json": b'{"items":[{"id":"old"}]}', "exercises.json": b'{"items":[{"id":"existing"}]}'}
        self.pin = {n:(len(b),hashlib.sha256(b).hexdigest()) for n,b in self.items.items()}
        self.payloads = {self.pin[n][1]:b for n,b in self.items.items()}
    def fetch(self, url):
        return self.payloads[url.rsplit("/",1)[-1]]
    def test_exact_repeat(self):
        with tempfile.TemporaryDirectory() as path:
            dest=Path(path)
            for _ in range(2):
                module.restore_snapshot(dest,self.fetch,self.pin)
                self.assertEqual({n:(dest/n).read_bytes() for n in self.items},self.items)
    def test_tamper_does_not_replace_any_existing_data(self):
        with tempfile.TemporaryDirectory() as path:
            dest=Path(path)
            for name in self.items: (dest/name).write_bytes(b"existing")
            self.payloads[self.pin["exercises.json"][1]]=b"tampered"
            with self.assertRaises(ValueError):
                module.restore_snapshot(dest,self.fetch,self.pin)
            for name in self.items:self.assertEqual((dest/name).read_bytes(),b"existing")
if __name__=="__main__":unittest.main()

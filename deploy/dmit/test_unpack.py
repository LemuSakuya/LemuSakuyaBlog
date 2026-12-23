import io
from pathlib import Path
import tarfile
import tempfile
import unittest

from unpack import extract


class UnpackTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "release"

    def unpack(self, entries, budget=100, allowed=None):
        stream = io.BytesIO()
        with tarfile.open(fileobj=stream, mode="w") as archive:
            for name, kind in entries:
                info = tarfile.TarInfo(name)
                info.type = kind
                info.size = 4 if info.isfile() else 0
                archive.addfile(info, io.BytesIO(b"test"))
        stream.seek(0)
        with tarfile.open(fileobj=stream, mode="r|") as archive:
            extract(archive, self.root, budget, allowed)

    def test_valid_paths(self):
        self.unpack([("./", tarfile.DIRTYPE), ("./diary/index.html", tarfile.REGTYPE)])
        self.assertEqual((self.root / "diary/index.html").read_text(), "test")

    def test_reject_traversal_and_links(self):
        for name, kind in [("../escape", tarfile.REGTYPE), ("/absolute", tarfile.REGTYPE),
                           ("a", tarfile.SYMTYPE), ("b", tarfile.LNKTYPE), ("c", tarfile.FIFOTYPE)]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.unpack([(name, kind)])
        self.assertFalse((self.root.parent / "escape").exists())

    def test_reject_duplicate_and_oversize_files(self):
        with self.assertRaises(ValueError):
            self.unpack([("large", tarfile.REGTYPE)], budget=3)
        with self.assertRaises(ValueError):
            self.unpack([("dup", tarfile.REGTYPE), ("./dup", tarfile.REGTYPE)])

    def test_require_exact_release_manifest(self):
        with self.assertRaises(ValueError):
            self.unpack([("extra", tarfile.REGTYPE)], allowed={"REVISION"})
        with self.assertRaises(ValueError):
            self.unpack([], allowed={"REVISION"})

import hashlib
import importlib.util
import io
import json
from pathlib import Path
import struct
import tarfile
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('linux_deb', ROOT / 'scripts/package-linux-deb.py')
PACKAGER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PACKAGER)
VERIFY_SPEC = importlib.util.spec_from_file_location('verify_deb', ROOT / 'scripts/verify-linux-deb.py')
VERIFIER = importlib.util.module_from_spec(VERIFY_SPEC)
VERIFY_SPEC.loader.exec_module(VERIFIER)


def read_ar(path):
    members = {}
    with path.open('rb') as source:
        assert source.read(8) == b'!<arch>\n'
        while header := source.read(60):
            assert len(header) == 60 and header[58:] == b'`\n'
            size = int(header[48:58])
            members[header[:16].decode().strip().rstrip('/')] = source.read(size)
            if size % 2:
                assert source.read(1) == b'\n'
    return members


class DebianPackageTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='deb-test-', dir=ROOT)
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.app = self.root / 'app'
        (self.app / 'resources').mkdir(parents=True)
        (self.root / 'build').mkdir()
        self.output = self.root / 'meme-builder.deb'
        self.metadata = {
            'name': 'meme-builder', 'version': '0.7.0',
            'build': {'linux': {'executableName': 'meme-builder'},
                      'deb': {'maintainer': 'Test Maintainer <test@example.org>',
                              'depends': ['libgtk-3-0', 'libnss3']}},
        }
        (self.root / 'package.json').write_text(json.dumps(self.metadata), encoding='utf-8')
        executable = bytearray(64)
        executable[:6] = b'\x7fELF\x02\x01'
        executable[18:20] = b'\x3e\x00'
        (self.app / 'meme-builder').write_bytes(executable)
        (self.app / 'chrome-sandbox').write_bytes(executable)
        (self.app / 'libEGL.so').write_bytes(executable)
        (self.app / 'resources/app.asar').write_bytes(b'fixture app')
        runtime = self.app / 'resources/frame-maker-runtime'
        runtime.mkdir(parents=True)
        fonts = self.app / 'resources/meme-fonts'
        fonts.mkdir()
        (runtime / 'frame_cli.py').write_text('fixture runtime', encoding='utf-8')
        (runtime / 'frames2.py').write_text('fixture frames', encoding='utf-8')
        (fonts / 'Anton-Regular.ttf').write_bytes(b'fixture font')
        (self.root / 'build/icon.png').write_bytes(
            b'\x89PNG\r\n\x1a\n' + b'\x00\x00\x00\x0dIHDR' + struct.pack('>II', 512, 512))

    def build(self):
        PACKAGER.build(self.app, self.output, self.root)

    def test_debian_members_permissions_and_checksums(self):
        self.build()
        self.assertRegex(VERIFIER.validate(self.output), r'^[a-f0-9]{64}$')
        members = read_ar(self.output)
        self.assertEqual(list(members), ['debian-binary', 'control.tar.gz', 'data.tar.gz'])
        self.assertEqual(members['debian-binary'], b'2.0\n')
        with tarfile.open(fileobj=io.BytesIO(members['control.tar.gz'])) as control:
            metadata = control.extractfile('./control').read().decode()
            self.assertIn('Architecture: amd64\n', metadata)
            self.assertIn('Depends: libgtk-3-0, libnss3\n', metadata)
            self.assertIn('Maintainer: Test Maintainer <test@example.org>\n', metadata)
            self.assertEqual(control.getmember('./postinst').mode, 0o755)
            self.assertEqual(control.getmember('./postrm').mode, 0o755)
            self.assertEqual(control.getmember('./prerm').mode, 0o755)
            self.assertIn(b'apparmor_parser -R /etc/apparmor.d/meme-builder', control.extractfile('./prerm').read())
            self.assertEqual(control.extractfile('./conffiles').read(), b'/etc/apparmor.d/meme-builder\n')
            checksums = control.extractfile('./md5sums').read().decode().splitlines()
            self.assertNotIn(b'rm ', control.extractfile('./postrm').read())
        with tarfile.open(fileobj=io.BytesIO(members['data.tar.gz'])) as data:
            for member in data.getmembers():
                self.assertEqual((member.uid, member.gid), (0, 0))
                self.assertFalse('..' in Path(member.name).parts)
                if member.isdir():
                    self.assertEqual(member.mode, 0o755)
            for filename in ['meme-builder', 'chrome-sandbox', 'libEGL.so']:
                self.assertEqual(data.getmember('./opt/MemeBuilder/' + filename).mode, 0o755)
            self.assertEqual(data.getmember('./opt/MemeBuilder/resources/app.asar').mode, 0o644)
            self.assertEqual(data.getmember('./usr/bin/meme-builder').linkname, '/opt/MemeBuilder/meme-builder')
            self.assertIn(b'Exec=/opt/MemeBuilder/meme-builder', data.extractfile('./usr/share/applications/meme-builder.desktop').read())
            self.assertIn(b'profile meme-builder /opt/MemeBuilder/meme-builder', data.extractfile('./etc/apparmor.d/meme-builder').read())
            for checksum in checksums:
                digest, filename = checksum.split('  ', 1)
                self.assertEqual(hashlib.md5(data.extractfile('./' + filename).read()).hexdigest(), digest)

    def test_refuses_existing_output(self):
        self.output.write_bytes(b'preserve')
        with self.assertRaisesRegex(ValueError, 'Refusing to overwrite'):
            self.build()
        self.assertEqual(self.output.read_bytes(), b'preserve')

    def test_rejects_windows_executable(self):
        (self.app / 'meme-builder').write_bytes(b'MZ' + bytes(62))
        with self.assertRaisesRegex(ValueError, 'ELF64'):
            self.build()
        self.assertFalse(self.output.exists())

    def test_rejects_backup_and_environment_files(self):
        for filename in ['config.json', '.env', 'main.js.bak-20260905']:
            with self.subTest(filename=filename):
                candidate = self.app / filename
                candidate.write_text('private', encoding='utf-8')
                with self.assertRaisesRegex(ValueError, 'Private or backup'):
                    self.build()
                candidate.unlink()

    def test_rejects_missing_asar(self):
        (self.app / 'resources/app.asar').rename(self.app / 'resources/missing')
        with self.assertRaisesRegex(ValueError, 'app.asar'):
            self.build()

    def test_rejects_missing_frame_runtime(self):
        runtime = self.app / 'resources/frame-maker-runtime'
        for filename in ['frame_cli.py', 'frames2.py']:
            with self.subTest(filename=filename):
                candidate = runtime / filename
                missing = runtime / (filename + '.missing')
                candidate.rename(missing)
                with self.assertRaisesRegex(ValueError, 'Missing frame runtime'):
                    self.build()
                missing.rename(candidate)

    def test_rejects_missing_frame_fonts(self):
        font = self.app / 'resources/meme-fonts/Anton-Regular.ttf'
        font.rename(font.with_suffix('.missing'))
        with self.assertRaisesRegex(ValueError, 'Missing bundled frame fonts'):
            self.build()


if __name__ == '__main__':
    unittest.main()

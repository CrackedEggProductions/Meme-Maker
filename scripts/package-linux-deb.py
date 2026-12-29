import argparse
import hashlib
import io
import json
import math
from pathlib import Path
import re
import shutil
import tarfile
import tempfile


ROOT = Path(__file__).resolve().parents[1]
PROFILE = '''abi <abi/4.0>,
include <tunables/global>

profile meme-builder /opt/MemeBuilder/meme-builder flags=(unconfined) {
  userns,
}
'''
CACHE_REFRESH = '''if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
fi
'''
POSTINST = '''#!/bin/sh
set -e
if [ "$1" = configure ]; then
  if [ -x /sbin/apparmor_parser ] && [ -d /sys/kernel/security/apparmor ]; then
    /sbin/apparmor_parser -r /etc/apparmor.d/meme-builder
  fi
'''+ CACHE_REFRESH + '''fi
exit 0
'''
POSTRM = '''#!/bin/sh
set -e
case "$1" in
  remove|purge)
'''+ CACHE_REFRESH + '''    ;;
esac
exit 0
'''
PRERM = '''#!/bin/sh
set -e
if [ "$1" = remove ] && [ -x /sbin/apparmor_parser ] && [ -d /sys/kernel/security/apparmor ]; then
  /sbin/apparmor_parser -R /etc/apparmor.d/meme-builder || true
fi
exit 0
'''
DESKTOP = '''[Desktop Entry]
Name=Meme Builder
Comment=Create memes and framed images
Exec=/opt/MemeBuilder/meme-builder %U
Terminal=false
Type=Application
Icon=meme-builder
StartupWMClass=Meme Builder
Categories=Graphics;
'''


def add_bytes(archive, name, contents, mode=0o644):
    payload = contents.encode('utf-8') if isinstance(contents, str) else contents
    entry = tarfile.TarInfo('./' + name)
    entry.size = len(payload)
    entry.mode = mode
    archive.addfile(entry, io.BytesIO(payload))


def add_ar_member(output, name, source):
    size = source.seek(0, 2)
    source.seek(0)
    if size > 9999999999:
        raise ValueError('Debian archive member exceeds ar format size limit')
    header = f'{name + "/":<16}{0:<12}{0:<6}{0:<6}{"100644":<8}{size:<10}`\n'
    output.write(header.encode('ascii'))
    shutil.copyfileobj(source, output, length=1024 * 1024)
    if size % 2:
        output.write(b'\n')


def build(app_dir, output, root=ROOT):
    app_dir, output, root = Path(app_dir), Path(output), Path(root)
    if output.exists():
        raise ValueError(f'Refusing to overwrite {output}')
    metadata = json.loads((root / 'package.json').read_text(encoding='utf-8'))
    settings = metadata['build']
    if settings['linux']['executableName'] != 'meme-builder':
        raise ValueError('Expected Linux executableName meme-builder')
    name = metadata['name']
    version = metadata['version']
    maintainer = settings['deb']['maintainer']
    dependencies = settings['deb']['depends']
    if not re.fullmatch(r'[a-z0-9][a-z0-9+.-]+', name):
        raise ValueError('Invalid Debian package name')
    if not re.fullmatch(r'[0-9][A-Za-z0-9.+~:-]*', version):
        raise ValueError('Invalid Debian version')
    if not re.fullmatch(r'[^\r\n<>]+ <[^\s<>@]+@[^\s<>@]+>', maintainer):
        raise ValueError('Debian maintainer must include a name and email')
    if not isinstance(dependencies, list) or not dependencies or any(
        not isinstance(dependency, str) or '\n' in dependency or '\r' in dependency
        for dependency in dependencies
    ):
        raise ValueError('Expected Debian dependency list')
    executable = app_dir / 'meme-builder'
    with executable.open('rb') as source:
        header = source.read(20)
    if header[:6] != b'\x7fELF\x02\x01' or header[18:20] != b'\x3e\x00':
        raise ValueError('Expected ELF64 little-endian x86_64 Linux executable')
    if not (app_dir / 'resources/app.asar').is_file():
        raise ValueError('Missing resources/app.asar')
    runtime = app_dir / 'resources/frame-maker-runtime'
    for required in ['frame_cli.py', 'frames2.py']:
        if not (runtime / required).is_file():
            raise ValueError(f'Missing frame runtime: {required}')
    if not any(path.is_file() and path.suffix.lower() in ('.ttf', '.otf')
               for path in (app_dir / 'resources/meme-fonts').rglob('*')):
        raise ValueError('Missing bundled frame fonts')
    files = sorted(app_dir.rglob('*'))
    for path in files:
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise ValueError(f'Unsupported payload entry: {path}')
        if any(part.startswith('.env') or '.bak-' in part or part in ('.git', 'config.json')
               for part in path.relative_to(app_dir).parts):
            raise ValueError(f'Private or backup file in payload: {path}')
    icon = (root / 'build/icon.png').read_bytes()
    if icon[:8] != b'\x89PNG\r\n\x1a\n' or icon[16:24] != (512).to_bytes(4, 'big') * 2:
        raise ValueError('Expected 512x512 PNG build/icon.png')
    output.parent.mkdir(parents=True, exist_ok=True)
    checksums = []
    installed_size = 0
    with tempfile.TemporaryDirectory(prefix='deb-', dir=output.parent) as temporary:
        data_path = Path(temporary) / 'data.tar.gz'
        with tarfile.open(data_path, 'w:gz', format=tarfile.GNU_FORMAT) as archive:
            directories = {'opt', 'opt/MemeBuilder', 'usr', 'usr/bin', 'usr/share',
                           'usr/share/applications', 'usr/share/icons',
                           'usr/share/icons/hicolor', 'usr/share/icons/hicolor/512x512',
                           'usr/share/icons/hicolor/512x512/apps', 'etc', 'etc/apparmor.d'}
            directories.update('opt/MemeBuilder/' + path.relative_to(app_dir).as_posix()
                               for path in files if path.is_dir())
            for directory in sorted(directories):
                entry = tarfile.TarInfo('./' + directory)
                entry.type, entry.mode = tarfile.DIRTYPE, 0o755
                archive.addfile(entry)
            for path in files:
                if not path.is_file():
                    continue
                destination = 'opt/MemeBuilder/' + path.relative_to(app_dir).as_posix()
                entry = tarfile.TarInfo('./' + destination)
                entry.size = path.stat().st_size
                installed_size += entry.size
                with path.open('rb') as source:
                    entry.mode = 0o755 if source.read(4) == b'\x7fELF' else 0o644
                    source.seek(0)
                    checksums.append(f'{hashlib.file_digest(source, "md5").hexdigest()}  {destination}')
                    source.seek(0)
                    archive.addfile(entry, source)
            for destination, payload in (
                ('usr/share/applications/meme-builder.desktop', DESKTOP.encode()),
                ('usr/share/icons/hicolor/512x512/apps/meme-builder.png', icon),
                ('etc/apparmor.d/meme-builder', PROFILE.encode()),
            ):
                add_bytes(archive, destination, payload)
                installed_size += len(payload)
                checksums.append(f'{hashlib.md5(payload).hexdigest()}  {destination}')
            entry = tarfile.TarInfo('./usr/bin/meme-builder')
            entry.type, entry.mode = tarfile.SYMTYPE, 0o777
            entry.linkname = '/opt/MemeBuilder/meme-builder'
            archive.addfile(entry)
        control_path = Path(temporary) / 'control.tar.gz'
        control = (f'Package: {name}\nVersion: {version}\nArchitecture: amd64\n'
                   f'Maintainer: {maintainer}\nDepends: {", ".join(dependencies)}\n'
                   f'Installed-Size: {math.ceil(installed_size / 1024)}\n'
                   'Section: utils\nPriority: optional\n'
                   'Description: Meme Builder image editor\n')
        with tarfile.open(control_path, 'w:gz', format=tarfile.GNU_FORMAT) as archive:
            add_bytes(archive, 'control', control)
            add_bytes(archive, 'conffiles', '/etc/apparmor.d/meme-builder\n')
            add_bytes(archive, 'md5sums', '\n'.join(checksums) + '\n')
            add_bytes(archive, 'postinst', POSTINST, 0o755)
            add_bytes(archive, 'prerm', PRERM, 0o755)
            add_bytes(archive, 'postrm', POSTRM, 0o755)
        with output.open('xb') as destination:
            destination.write(b'!<arch>\n')
            add_ar_member(destination, 'debian-binary', io.BytesIO(b'2.0\n'))
            for archive_path in (control_path, data_path):
                with archive_path.open('rb') as source:
                    add_ar_member(destination, archive_path.name, source)
    print(f'Created {output} ({output.stat().st_size} bytes)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Package Linux x64 Electron output as a Debian installer')
    parser.add_argument('--app-dir', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    arguments = parser.parse_args()
    build(arguments.app_dir, arguments.output)

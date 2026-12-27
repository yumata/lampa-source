"""Check archives in place, including launcher permissions, helpers and resource links."""
import json
import pathlib
import posixpath
import plistlib
import re
import stat
import struct
import sys
import tarfile
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
BUILD = HERE.parents[1] / 'build'
VERSION = json.loads((HERE / 'package.json').read_text())['version']


def executable(data, os, arch):
    if os == 'macOS':
        assert data[:4] == b'\xcf\xfa\xed\xfe'
        assert struct.unpack_from('<I', data, 4)[0] == {'x64': 0x1000007, 'arm64': 0x100000c}[arch]
        if arch == 'arm64':
            offset, signed = 32, False
            for _ in range(struct.unpack_from('<I', data, 16)[0]):
                kind, size = struct.unpack_from('<II', data, offset)
                if kind == 0x1d:
                    start, length = struct.unpack_from('<II', data, offset + 8)
                    signed = 0 < start < start + length <= len(data)
                offset += size
            assert signed, 'missing arm64 linker signature'
    else:
        assert data[:6] == b'\x7fELF\x02\x01'
        assert struct.unpack_from('<H', data, 18)[0] == {'x64': 62, 'arm64': 183}[arch]


def verify(package):
    platform, arch = re.match(r'ISKRA-.*-(macOS|Linux)-(x64|arm64)\.', package.name).groups()
    names, links, data = set(), {}, {}
    prefix = 'ISKRA.app/Contents/' if platform == 'macOS' else 'ISKRA/'
    base = prefix + ('Resources/app/' if platform == 'macOS' else 'resources/app/')
    binary = prefix + ('MacOS/ISKRA' if platform == 'macOS' else 'iskra')

    def check(name, mode, content, link=None):
        assert name.startswith('ISKRA.app/' if platform == 'macOS' else 'ISKRA/')
        assert '..' not in name.split('/') and not name.startswith('/') and name not in names
        assert 'default_app.asar' not in name and 'TorrServer' not in name
        assert not name.endswith(('.exe', '.pfx', '.apk', '.key', 'server-choice.json', 'library.json'))
        names.add(name)
        if link:
            links[name] = posixpath.normpath(posixpath.join(posixpath.dirname(name), link))
        if name in [binary, base + 'iskra-library'] or '/Contents/MacOS/' in name and content:
            assert mode & 0o111, name
            executable(content, platform, arch)
        if name.startswith(base) or name.endswith('.app/Contents/Info.plist'):
            data[name] = content

    if platform == 'macOS':
        with zipfile.ZipFile(package) as archive:
            for item in archive.infolist():
                buf = archive.read(item)
                mode = item.external_attr >> 16
                check(item.filename, mode, buf, buf.decode() if stat.S_ISLNK(mode) else None)
        assert len(links) >= 10
        # Resolve each path component separately, including Versions/Current.
        for target in links.values():
            resolved = ''
            for component in target.split('/'):
                resolved = posixpath.join(resolved, component)
                resolved = links.get(resolved, resolved)
            assert resolved in names or resolved + '/' in names, target
        for name, buf in data.items():
            if name.endswith('.app/Contents/Info.plist'):
                app = plistlib.loads(buf)
                assert app['CFBundleVersion'] == VERSION
                assert name[:-len('Info.plist')] + 'MacOS/' + app['CFBundleExecutable'] in names
                assert app['CFBundleIdentifier'].startswith('app.iskra.desktop')
    else:
        with tarfile.open(package, 'r|gz') as archive:
            for item in archive:
                buf = archive.extractfile(item).read() if item.isfile() else b''
                check(item.name, item.mode, buf, item.linkname)
                assert not (item.mode & 0o6000)
        assert prefix + 'libffmpeg.so' in names
    assert binary in names and base + 'iskra-library' in names
    for entry in ('main.cjs', 'library.cjs', 'preload.cjs', 'server.cjs', 'package.json', 'README.md'):
        assert data[base + entry] == (HERE / entry).read_bytes(), entry
    assert b'window.iskraShell' in data[base + 'start.html']
    assets = (BUILD / 'iskra-assets.txt').read_text(encoding='utf-8').splitlines()
    for asset in assets:
        assert data[base + 'site/' + asset] == (BUILD / 'iskra' / asset).read_bytes(), asset
    print(package.name, 'OK:', len(names), 'entries,', len(links), 'links,', len(assets), 'web assets')


if __name__ == '__main__':
    directory = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else BUILD / 'packages'
    for platform, extension in [('macOS', '.zip'), ('Linux', '.tar.gz')]:
        for arch in ('arm64', 'x64'):
            verify(directory / f'ISKRA-{VERSION}-{platform}-{arch}{extension}')

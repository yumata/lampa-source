"""Cross-package official Electron runtimes without extracting Mac symlinks on Windows.

    npm run build:iskra
    python desktop/cross/build.py --out build/packages

Go uses the repository's vendored modules. No npm hooks, server binaries or user
files are bundled. App binaries and every runtime are checked before packaging.
"""
import argparse
import hashlib
import io
import json
import os
import pathlib
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import tarfile
import urllib.request
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BUILD = ROOT / 'build'
VERSION = json.loads((HERE / 'package.json').read_bytes())['version']
ELECTRON = '45.8.2'
SUMS = {
    'darwin-arm64': '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
    'darwin-x64': '5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f',
    'linux-x64': 'fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3',
    'linux-arm64': '95495383472fad0dd0ad369db46ec53b59ec74b47ce44efc3f67011b8b31eecc',
}
ICON = (ROOT / 'devices/pwa/iskra-512.png').read_bytes()
ID = 'app.iskra.desktop'


def sha256(p):
    with p.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def runtime(cache, target):
    name = f'electron-v{ELECTRON}-{target}.zip'
    output = cache / name
    if not output.exists():
        cache.mkdir(parents=True, exist_ok=True)
        link = f'https://github.com/electron/electron/releases/download/v{ELECTRON}/{name}'
        part = output.with_suffix('.partial')
        with urllib.request.urlopen(link, timeout=180) as src, part.open('wb') as out:
            shutil.copyfileobj(src, out)
        if sha256(part) != SUMS[target]:
            raise ValueError('Unexpected Electron release hash for ' + target)
        part.replace(output)
    if sha256(output) != SUMS[target]:
        raise ValueError('Corrupted Electron archive ' + name)
    return zipfile.ZipFile(output)


def entries(platform, arch):
    """Yield only checked-in shell files and the web build allowlist."""
    go_arch = 'amd64' if arch == 'x64' else arch
    suffix = '.exe' if platform == 'windows' else ''
    output = BUILD / ('iskra-library-' + platform + '-' + go_arch + suffix)
    subprocess.run(['go', 'build', '-mod=vendor', '-buildvcs=false', '-trimpath', '-ldflags',
                    '-s -w', '-o', str(output), '.'], cwd=HERE.parent / 'Room', check=True,
                   env=dict(os.environ, GOOS=platform, GOARCH=go_arch, CGO_ENABLED='0', GOPROXY='off'))
    yield 'iskra-library' + suffix, output.read_bytes(), 0o755
    for name in ('main.cjs', 'preload.cjs', 'server.cjs', 'library.cjs', 'package.json'):
        yield name, (HERE / name).read_bytes(), 0o644
    yield 'icon.png', ICON, 0o644
    yield 'README.md', (HERE / 'README.md').read_bytes(), 0o644
    yield 'LICENSE.txt', (ROOT / 'LICENSE').read_bytes(), 0o644
    yield 'Go.LICENSE.txt', (HERE.parent / 'Room/Go.LICENSE.txt').read_bytes(), 0o644
    yield 'SOURCES.txt', ('ISKRA ' + VERSION + '\nhttps://github.com/CyberRat-blip/ISKRA/tree/iskra-tv\n'
                          'Lampa · GPL-2.0 · LICENSE.txt\nElectron ' + ELECTRON + ' · MIT\n'
                          'PeerJS · MIT · site/vendor/peerjs-LICENSE.txt\njsQR · Apache 2.0 · site/vendor/jsqr-LICENSE.txt\n'
                          'Mediabunny 1.66.8 · MPL-2.0 · site/vendor/mediabunny-LICENSE.txt · https://www.npmjs.com/package/mediabunny/v/1.66.8\n'
                          'TweetNaCl.js · public domain · site/vendor/TweetNaCl-LICENSE.txt\n').encode(), 0o644
    assets = BUILD / 'iskra'
    page = (HERE.parent / 'Resources/start.html').read_text(encoding='utf-8')
    page = page.replace('/*PALETTE*/', '/*LOOK*/' + (assets / 'palette.js').read_text(encoding='utf-8'))
    page = page.replace('<!--LOGO-->', (assets / 'icons/iskra.svg').read_text(encoding='utf-8'))
    page = page.replace('Server.exe', 'Server')
    yield 'start.html', page.encode(), 0o644
    for name in (BUILD / 'iskra-assets.txt').read_text(encoding='utf-8').splitlines():
        file = assets / name
        if not name or ':' in name or '\\' in name or '..' in name or name.startswith('/') or not file.resolve().is_relative_to(assets.resolve()):
            raise ValueError(name)
        if re.search(r'(?i)\.(exe|cmd|bat|ps1|dmg|pfx|jar|apk|dll|zip|so|dylib|key|keystore)$', name):
            raise ValueError(name)
        yield 'site/' + name, file.read_bytes(), 0o644


def mac_files(source):
    # Retain the framework name and the Unix links the loader uses to find it.
    for item in source.infolist():
        original = item.filename
        if original.endswith('/default_app.asar'):
            continue
        name = original.replace('Electron.app/', 'ISKRA.app/', 1)
        name = name.replace('Electron Helper', 'ISKRA Helper')
        if name == 'ISKRA.app/Contents/MacOS/Electron':
            name = 'ISKRA.app/Contents/MacOS/ISKRA'
        if not name.startswith('ISKRA.app/'):
            name = 'ISKRA.app/Contents/Resources/electron-' + name
        data = source.read(item)
        if name == 'ISKRA.app/Contents/Resources/electron.icns':
            # Wrap the project's existing, unmodified PNG icon in an ICNS file.
            data = struct.pack('>4sI4sI', b'icns', len(ICON) + 16, b'ic09', len(ICON) + 8) + ICON
        if name.endswith('.app/Contents/Info.plist'):
            info = plistlib.loads(data)
            executable = name.split('/')[-3][:-4]
            if executable == 'ISKRA' or executable.startswith('ISKRA Helper'):
                identifier = ID if executable == 'ISKRA' else ID + '.helper' + ''.join('.' + v for v in re.findall(r'\((\w+)\)', executable))
                info.update(CFBundleName=executable, CFBundleDisplayName=executable, CFBundleExecutable=executable,
                            CFBundleIdentifier=identifier, CFBundleShortVersionString=VERSION, CFBundleVersion=VERSION)
                if executable == 'ISKRA':
                    info.update(LSApplicationCategoryType='public.app-category.entertainment',
                                NSLocalNetworkUsageDescription='ISKRA подключается к выбранному вами Server и вашим устройствам.')
            data = plistlib.dumps(info)
        yield name, data, item.external_attr >> 16


def build_mac(source, files, dest):
    with zipfile.ZipFile(dest, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as out:
        def write(name, data, mode):
            info = zipfile.ZipInfo(name)
            info.create_system = 3
            info.external_attr = mode << 16
            if name.endswith('/'):
                info.external_attr |= 0x10
            out.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
        for name, data, mode in mac_files(source):
            write(name, data, mode)
        for name, data, mode in files:
            write('ISKRA.app/Contents/Resources/app/' + name, data, stat.S_IFREG | mode)


def build_linux(source, files, dest):
    with tarfile.open(dest, 'w:gz', compresslevel=6) as out:
        def write(name, data, mode):
            info = tarfile.TarInfo('ISKRA/' + name)
            info.mode = stat.S_IMODE(mode) & 0o777
            if stat.S_ISDIR(mode):
                info.type = tarfile.DIRTYPE
            elif stat.S_ISLNK(mode):
                info.type = tarfile.SYMTYPE
                info.linkname = data.decode()
            else:
                info.size = len(data)
            out.addfile(info, io.BytesIO(data))
        for item in source.infolist():
            name = item.filename
            if name == 'resources/default_app.asar':
                continue
            write('iskra' if name == 'electron' else name, source.read(item), item.external_attr >> 16)
        for name, data, mode in files:
            write('resources/app/' + name, data, mode)
        text = 'Распакуйте папку целиком и запустите ./iskra от обычного пользователя.\nИнструкция в resources/app/README.md\n'
        write('README.txt', text.encode(), 0o644)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=pathlib.Path, default=BUILD / 'packages')
    parser.add_argument('--cache', type=pathlib.Path, default=BUILD / 'electron-cache')
    parser.add_argument('--targets', nargs='+', choices=[*SUMS, 'windows-test'], default=list(SUMS))
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    for target in args.targets:
        if target == 'windows-test':
            # This unpacked directory is only used by the local Electron tests.
            for name, data, _ in entries('windows', 'x64'):
                file = args.out / 'test-shell' / name
                file.parent.mkdir(exist_ok=True, parents=True)
                file.write_bytes(data)
            continue
        platform, arch = target.split('-')
        files = entries(platform, arch)
        dest = args.out / (f'ISKRA-{VERSION}-macOS-{arch}.zip' if platform == 'darwin' else f'ISKRA-{VERSION}-Linux-{arch}.tar.gz')
        temp = dest.with_suffix(dest.suffix + '.partial')
        with runtime(args.cache, target) as source:
            (build_mac if platform == 'darwin' else build_linux)(source, files, temp)
        temp.replace(dest)
        print(dest.name, sha256(dest), flush=True)


if __name__ == '__main__':
    main()

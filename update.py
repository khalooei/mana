#!/usr/bin/env python3
"""Install the latest stable Mana bundle from a public GitHub release."""

import fcntl
import hashlib
import hmac
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import BadZipFile, ZipFile

UUID = 'moassistant@moassistant.local'
ASSET = 'mana.shell-extension.zip'
REPOSITORY = re.compile(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}')
TAG = re.compile(r'v[0-9]+\.[0-9]+\.[0-9]+')
MAX_DOWNLOAD = 4 * 1024 * 1024
MAX_UNPACKED = 12 * 1024 * 1024


class GitHubRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        destination = urlsplit(newurl)
        host = destination.hostname or ''
        if destination.scheme != 'https' or not (
            host in {'github.com', 'api.github.com'} or host.endswith('.githubusercontent.com')
        ):
            raise ValueError('Unexpected redirect from GitHub')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def open_url(url, accept):
    request = Request(url, headers={'Accept': accept, 'User-Agent': 'Mana-Updater/1'})
    return build_opener(GitHubRedirects()).open(request, timeout=15)


def get(url, accept):
    with open_url(url, accept) as response:
        data = response.read(MAX_DOWNLOAD + 1)
    if len(data) > MAX_DOWNLOAD:
        raise ValueError('GitHub response exceeded size limit')
    return data


def download(url, total, progress):
    payload = bytearray()
    progress('downloading', 0, total)
    with open_url(url, 'application/octet-stream') as response:
        while len(payload) <= total:
            chunk = response.read1(min(8_192, total + 1 - len(payload)))
            if not chunk:
                break
            payload.extend(chunk)
            progress('downloading', min(len(payload), total), total)
    return payload


def no_progress(_phase, _received=0, _total=0):
    pass


def print_progress(phase, received=0, total=0):
    print(f'progress {phase} {received} {total}', flush=True)


def inspect_package(package):
    with ZipFile(package) as bundle:
        paths = set()
        total = 0
        for member in bundle.infolist():
            name = member.filename
            parts = PurePosixPath(name).parts
            file_type = stat.S_IFMT(member.external_attr >> 16)
            if (not parts or name.startswith('/') or '\\' in name or '..' in parts or
                    parts in paths or file_type not in {0, stat.S_IFREG, stat.S_IFDIR}):
                raise ValueError('Unsafe member in update package')
            paths.add(parts)
            total += member.file_size
        if total > MAX_UNPACKED:
            raise ValueError('Update package exceeds uncompressed size limit')
        metadata = json.loads(bundle.read('metadata.json'))
        if metadata.get('uuid') != UUID or type(metadata.get('version')) is not int:
            raise ValueError('Update package has invalid metadata')
        return metadata


def installed_version():
    data = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share')
    installed = data / 'gnome-shell' / 'extensions' / UUID / 'metadata.json'
    current = Path(__file__).resolve().with_name('metadata.json')
    return max(json.loads(path.read_text())['version'] for path in {installed, current} if path.is_file())


def numeric_version(version):
    return tuple(int(part) for part in version.split('.'))


def update(repository, shell_major, progress=no_progress, check_only=False):
    release = json.loads(get(f'https://api.github.com/repos/{repository}/releases/latest',
                             'application/vnd.github+json'))
    tag = release['tag_name']
    if release['draft'] or release['prerelease'] or not TAG.fullmatch(tag):
        raise ValueError('Expected a stable release tagged vMAJOR.MINOR.PATCH')
    metadata_path = Path(__file__).resolve().with_name('metadata.json')
    running = json.loads(metadata_path.read_text())['version-name']
    if numeric_version(tag[1:]) <= numeric_version(running):
        return 'upToDate'

    asset = next((item for item in release['assets'] if item['name'] == ASSET), None)
    if asset is None:
        return 'updatePackageMissing'
    digest = asset.get('digest') or ''
    if not re.fullmatch(r'sha256:[0-9a-f]{64}', digest) or not 0 < asset['size'] <= MAX_DOWNLOAD:
        raise ValueError('Release asset is missing a valid digest or size')

    if check_only:
        print(f'version {tag[1:]}', flush=True)
        return 'updateAvailable'

    current = installed_version()
    payload = download(f'https://github.com/{repository}/releases/download/{tag}/{ASSET}',
                       asset['size'], progress)
    progress('verifying')
    if len(payload) != asset['size'] or not hmac.compare_digest(hashlib.sha256(payload).hexdigest(), digest[7:]):
        raise ValueError('Release asset integrity check failed')
    with tempfile.TemporaryDirectory(prefix='mana-update-') as directory:
        package = Path(directory) / ASSET
        package.write_bytes(payload)
        metadata = inspect_package(package)
        if metadata.get('version-name') != tag[1:]:
            raise ValueError('Package version does not match the release tag')
        if metadata['version'] <= current:
            return 'upToDate'
        if shell_major not in metadata.get('shell-version', []):
            return 'incompatibleUpdate'
        progress('installing')
        subprocess.run(['gnome-extensions', 'install', '--force', str(package)], check=True, timeout=25,
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    return 'updateInstalled'


def main(repository, shell_major, progress=no_progress, check_only=False):
    if not REPOSITORY.fullmatch(repository) or repository.split('/')[1] in {'.', '..'}:
        return 'badRepository'
    cache = Path(os.environ.get('XDG_CACHE_HOME') or Path.home() / '.cache') / 'moassistant'
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (cache / 'update.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 'updateBusy'
        return update(repository, shell_major, progress, check_only)


if __name__ == '__main__':
    try:
        repository, shell_major, *options = sys.argv[1:]
        if set(options) - {'--progress', '--check-only'}:
            raise ValueError('Unknown updater option')
        progress = print_progress if '--progress' in options else no_progress
        print(main(repository, shell_major, progress, '--check-only' in options))
    except (OSError, ValueError, KeyError, TypeError, RuntimeError, BadZipFile, subprocess.SubprocessError) as error:
        print(f'Mana update: {error}', file=sys.stderr)
        print('updateError')
